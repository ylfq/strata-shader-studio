/**
 * 输入驱动（纯前向）整图类型推断与严格 WGSL 约束校验求解器。
 * 沿 Kahn 拓扑序自上游向下游单遍推进，实时拦截环路、重复输入与类型不兼容。
 */

import { isScalarType, type MathType } from '../math'
import { scoreLocalCandidate } from './CandidateScorer'
import { bindingPivot, enumerateClauseBindings, instantiateClausePorts } from './ClauseInstantiator'
import { sharperFailure, type UnifyFailureKind } from './ImplicitConversion'
import {
  buildForwardFailureDiagnostic,
  type AliveClause,
  type SolvedNode,
  type SolveResult,
  type SolverEdge,
  type SolverNode,
} from './SolverDiagnostics'
import {
  DIM_1,
  DIM_GEN,
  SCALAR_BOOL,
  SCALAR_NUM,
  cloneEnv,
  decomposeMathType,
  dimToBit,
  initClauseEnv,
  scalarToBit,
  type ConcreteBindings,
  type TypeExpr,
  type VarEnv,
} from './TypeAst'
import { hasGenBroadcastUnion, isStrictlyScalarInEnv, resolveClausePort, unifyTypeExprs } from './TypeUnifier'

const EMPTY_ENV: VarEnv = new Map()

/**
 * 构造源具体类型在合法隐式转换下的目标可行域 `TypeExpr`：
 * - `gen<1>` 可扩展至 `gen<1 | 2 | 3 | 4>`；
 * - 数值标量/向量（f32 / i32 / u32）可在同维或扩展维下互转（不含 `bool`）；
 * - `bool` 仅允许精确匹配或 `bool -> vec<N, bool>`；方阵仅允许同阶精确匹配。
 */
function mathTypeToImplicitExpr(type: MathType): TypeExpr {
  const { shape, dim, scalar } = decomposeMathType(type)
  if (shape === 'mat') return { kind: 'mat', dim: { kind: 'dimConst', value: dim } }
  const scalarMask = scalar === 'bool' ? SCALAR_BOOL : SCALAR_NUM
  if (shape === 'vec') {
    return {
      kind: 'vec',
      dim: { kind: 'dimConst', value: dim },
      scalar: { kind: 'scalarMask', mask: scalarMask },
    }
  }
  return {
    kind: 'gen',
    dim: { kind: 'dimMask', mask: DIM_GEN },
    scalar: { kind: 'scalarMask', mask: scalarMask },
  }
}

/** 将具体绑定冻结为仅含单个置位的变量域环境（供锁定签名或非重载节点使用）。 */
function freezeBindingToAlive(node: SolverNode, binding: ConcreteBindings): AliveClause[] {
  const clause = node.scheme.clauses[binding.clauseIndex]
  if (!clause) return []
  const env: VarEnv = new Map()
  for (const tp of clause.typeParams) {
    if (tp.paramKind === 'dim') {
      const d = binding.dims.get(tp.name)
      env.set(tp.name, d ? dimToBit(d) & tp.mask : tp.mask)
    } else {
      const s = binding.scalars.get(tp.name)
      env.set(tp.name, s ? scalarToBit(s) & tp.mask : tp.mask)
    }
  }
  return [{ clauseIndex: binding.clauseIndex, env }]
}

/** 初始化节点的初始存活子句集合（区分锁定绑定、非自动重载手选绑定与完整泛型方案）。 */
function initNodeClauses(node: SolverNode): AliveClause[] {
  if (node.locked) return freezeBindingToAlive(node, node.locked)
  if (!node.overloadable && node.preferred) {
    const frozen = freezeBindingToAlive(node, node.preferred)
    if (frozen.length > 0) return frozen
  }
  return node.scheme.clauses.map((clause, clauseIndex) => ({
    clauseIndex,
    env: initClauseEnv(clause),
  }))
}

/**
 * 执行整图前向类型推断与约束校验：
 * 1. 按 Kahn 拓扑序从上游到下游单遍推进，同时拦截环路与重复输入；
 * 2. 每个节点仅根据自身已连线的具体输入与本地偏好锁定唯一签名；
 * 3. 下游不会反向篡改上游类型；遇到冲突立即返回精准的中文诊断对象。
 */
export function solveGraphTypes(nodes: readonly SolverNode[], edges: readonly SolverEdge[]): SolveResult {
  const nodeMap = new Map<string, SolverNode>()
  const incoming = new Map<string, SolverEdge[]>()
  const outgoing = new Map<string, SolverEdge[]>()

  for (const node of nodes) {
    if (nodeMap.has(node.id)) {
      return { ok: false, diagnostic: { code: 'PORT_MISSING', message: `重复的节点标识 ${node.id}` } }
    }
    nodeMap.set(node.id, node)
    incoming.set(node.id, [])
    outgoing.set(node.id, [])
  }

  for (const edge of edges) {
    const ins = incoming.get(edge.to)
    if (!ins || !nodeMap.has(edge.from)) {
      return { ok: false, diagnostic: { code: 'PORT_MISSING', edge, message: '连线引用了不存在的节点' } }
    }
    if (ins.some(e => e.input === edge.input)) {
      return { ok: false, diagnostic: { code: 'DUPLICATE_INPUT', edge, message: `输入端口 ${edge.input} 存在重复连接` } }
    }
    ins.push(edge)
  }

  for (const ins of incoming.values()) {
    for (const edge of ins) outgoing.get(edge.from)!.push(edge)
  }

  // Kahn 拓扑排序与环路检测
  const inDegree = new Map<string, number>([...incoming].map(([id, list]) => [id, list.length]))
  const order: string[] = []
  for (const node of nodes) {
    if (inDegree.get(node.id) === 0) order.push(node.id)
  }
  for (const id of order) {
    for (const edge of outgoing.get(id)!) {
      const next = inDegree.get(edge.to)! - 1
      inDegree.set(edge.to, next)
      if (next === 0) order.push(edge.to)
    }
  }
  if (order.length !== nodes.length) {
    return { ok: false, diagnostic: { code: 'CYCLE', message: '无法连接：检测到循环引用' } }
  }

  const resolved = new Map<string, SolvedNode>()
  const narrowed = new Map<string, readonly AliveClause[]>()

  for (const id of order) {
    const node = nodeMap.get(id)!
    let alive = initNodeClauses(node)
    if (alive.length === 0) {
      return { ok: false, diagnostic: { code: 'PORT_MISSING', message: `节点 ${node.id} 没有合法签名` } }
    }

    const ins = incoming.get(id)!
    const concreteInputs = new Map<string, MathType>()

    // 按当前节点的入边执行单向前向合一（上游已在拓扑序中完全确定具体输出类型）
    for (const edge of ins) {
      const srcSolved = resolved.get(edge.from)!
      const srcOut = srcSolved.outputs.find(o => o.key === edge.output)
      if (!srcOut) {
        return {
          ok: false,
          diagnostic: {
            code: 'PORT_MISSING',
            edge,
            message: `端口不兼容：上游节点不存在输出端口 ${edge.output ?? '输出'}`,
          },
        }
      }
      const emittedType = srcOut.type
      concreteInputs.set(edge.input, emittedType)
      const emittedExpr = mathTypeToImplicitExpr(emittedType)

      const nextAlive: AliveClause[] = []
      let bestErr: UnifyFailureKind | null = null

      for (const item of alive) {
        const clause = node.scheme.clauses[item.clauseIndex]!
        const tPort = resolveClausePort(clause, 'in', edge.input, item.env)
        if (!tPort) {
          bestErr = sharperFailure(bestErr, 'PORT_MISSING')
          continue
        }
        const res = unifyTypeExprs(emittedExpr, EMPTY_ENV, tPort.expr, tPort.env)
        if (res.ok) {
          nextAlive.push({ clauseIndex: item.clauseIndex, env: res.inEnv })
        } else {
          bestErr = sharperFailure(bestErr, res.reason)
        }
      }

      if (nextAlive.length === 0) {
        return {
          ok: false,
          diagnostic: buildForwardFailureDiagnostic(edge, bestErr ?? 'SHAPE_MISMATCH', emittedType, node, alive),
        }
      }
      alive = nextAlive
    }

    // 严格 WGSL 全标量输入守卫：可接受向量的端口全部已连线且均为严格标量时，输出维度锁定为 N = 1
    if (ins.length > 0) {
      const guarded: AliveClause[] = []
      for (const item of alive) {
        const clause = node.scheme.clauses[item.clauseIndex]!
        if (!hasGenBroadcastUnion(clause) || clause.inputs.length === 0) {
          guarded.push(item)
          continue
        }
        const vectorCapablePorts = clause.inputs.filter(p => !isStrictlyScalarInEnv(p.type, item.env))
        const allWiredStrictlyScalar =
          vectorCapablePorts.length > 0 &&
          vectorCapablePorts.every(
            p => p.key !== undefined && concreteInputs.has(p.key) && isScalarType(concreteInputs.get(p.key)!),
          )
        if (!allWiredStrictlyScalar) {
          guarded.push(item)
          continue
        }
        const out = clause.outputs[0]!.type
        if (out.kind === 'gen' && out.dim.kind === 'dimVar') {
          const nextMask = (item.env.get(out.dim.name) ?? 0) & DIM_1
          if (nextMask === 0) continue
          const nextEnv = cloneEnv(item.env)
          nextEnv.set(out.dim.name, nextMask)
          guarded.push({ clauseIndex: item.clauseIndex, env: nextEnv })
        } else {
          guarded.push(item)
        }
      }
      if (guarded.length === 0) {
        return {
          ok: false,
          diagnostic: {
            code: 'DIM_MISMATCH',
            edge: ins[0],
            message: '维度不兼容：所有输入均为标量时运算结果为标量，不能直接输出向量类型',
          },
        }
      }
      alive = guarded
    }

    narrowed.set(id, alive)

    // 按局部输入约束与节点自身偏好挑选分值最优的唯一具体绑定
    const candidates: ConcreteBindings[] = []
    for (const item of alive) {
      const clause = node.scheme.clauses[item.clauseIndex]!
      candidates.push(...enumerateClauseBindings(item.clauseIndex, clause, item.env))
    }
    if (candidates.length === 0) {
      return { ok: false, diagnostic: { code: 'SHAPE_MISMATCH', message: `节点 ${node.id} 没有满足输入约束的签名` } }
    }
    candidates.sort((a, b) => scoreLocalCandidate(node, a, concreteInputs) - scoreLocalCandidate(node, b, concreteInputs))

    const best = candidates[0]!
    if (!Number.isFinite(scoreLocalCandidate(node, best, concreteInputs))) {
      return { ok: false, diagnostic: { code: 'SHAPE_MISMATCH', message: `节点 ${node.id} 没有满足输入约束的签名` } }
    }
    const clause = node.scheme.clauses[best.clauseIndex]!
    const ports = instantiateClausePorts(clause, best)
    const pivot = bindingPivot(clause, best, ports.inputs, ports.outputs)
    resolved.set(id, {
      id,
      clauseIndex: best.clauseIndex,
      clause,
      bindings: best,
      inputs: ports.inputs,
      outputs: ports.outputs,
      pivot,
    })
  }

  return { ok: true, resolved, narrowed }
}
