/**
 * 节点局部候选绑定的代价评分器。
 * 在满足输入约束的全部候选具体绑定中，按词典序权重选出最保真、最贴合用户偏好的唯一签名。
 */

import { aggregateDistance, type MathType } from '../math'
import { bindingPivot, instantiateClausePorts } from './ClauseInstantiator'
import { evaluateImplicitConversion } from './ImplicitConversion'
import type { SolverNode } from './SolverDiagnostics'
import { decomposeMathType, type ConcreteBindings } from './TypeAst'

/** 判断候选绑定是否与用户偏好绑定在子句及全部泛型变量取值上完全一致。 */
function bindingMatchesPreferred(candidate: ConcreteBindings, preferred: ConcreteBindings): boolean {
  if (candidate.clauseIndex !== preferred.clauseIndex) return false
  for (const [k, v] of candidate.dims) if (preferred.dims.get(k) !== v) return false
  for (const [k, v] of candidate.scalars) if (preferred.scalars.get(k) !== v) return false
  return true
}

/**
 * 为单个候选具体绑定打分（分值越低越优先；不满足隐式转换时返回 `+Infinity`）：
 * - 第一层级（`100000` / `10000` / `100`）：优先精确匹配，其次避免有损数值截断、一般数值转换与标量扩展；
 * - 第二层级（`-500` / `distance × 10` / `-50`）：在同等精度下优先保留用户当前手选或最近邻偏好签名；
 * - 第三层级（`3` / `2` / `0.1` / `0.01`）：确定性平局打破（靠前子句、标量优先、较小维度、`f32 > i32 > u32 > bool`）。
 */
export function scoreLocalCandidate(
  node: SolverNode,
  binding: ConcreteBindings,
  concreteInputs: ReadonlyMap<string, MathType>,
): number {
  const clause = node.scheme.clauses[binding.clauseIndex]!
  const ports = instantiateClausePorts(clause, binding)
  const pivot = bindingPivot(clause, binding, ports.inputs, ports.outputs)

  // 1. 隐式转换代价（精确匹配 > 无损数值提升 > 标量扩展 > 有损截断）
  let narrowingCasts = 0
  let numericCasts = 0
  let splats = 0
  for (const [inputKey, srcOut] of concreteInputs) {
    const targetIn = ports.inputs.find(i => i.key === inputKey)?.type
    if (!targetIn) return Number.POSITIVE_INFINITY
    const conv = evaluateImplicitConversion(srcOut, targetIn)
    if (!conv.ok) return Number.POSITIVE_INFINITY
    if (conv.narrowing) narrowingCasts++
    if (conv.numericCast) numericCasts++
    if (conv.splat) splats++
  }

  // 2. 在同等数值精度前提下，尽量保留用户当前/手选的签名偏好
  let prefScore = 0
  if (node.preferred && bindingMatchesPreferred(binding, node.preferred)) {
    prefScore = -500
  } else if (node.preferred) {
    const prefClause = node.scheme.clauses[node.preferred.clauseIndex]
    if (prefClause) {
      const prefPorts = instantiateClausePorts(prefClause, node.preferred)
      const prefPivot = bindingPivot(prefClause, node.preferred, prefPorts.inputs, prefPorts.outputs)
      if (pivot && prefPivot) prefScore = aggregateDistance(pivot, prefPivot) * 10
    }
  } else if (node.scheme.preferredFirst && pivot === node.scheme.preferredFirst) {
    prefScore = -50
  }

  // 3. 确定性平局规则：靠前子句、标量优先于向量/矩阵、较小维度优先、f32 > i32 > u32 > bool
  const traits = pivot ? decomposeMathType(pivot) : null
  const shapeRank = traits ? (traits.shape === 'scalar' ? 0 : traits.shape === 'vec' ? 1 : 2) : 0
  const dimRank = traits ? traits.dim : 0
  const scalarRank = traits
    ? traits.scalar === 'scalar'
      ? 0
      : traits.scalar === 'int'
        ? 1
        : traits.scalar === 'uint'
          ? 2
          : 3
    : 0

  return (
    narrowingCasts * 100000 +
    numericCasts * 10000 +
    splats * 100 +
    prefScore +
    binding.clauseIndex * 3 +
    shapeRank * 2 +
    dimRank * 0.1 +
    scalarRank * 0.01
  )
}
