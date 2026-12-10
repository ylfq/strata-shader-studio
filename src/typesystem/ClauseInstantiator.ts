/**
 * 泛型子句的单态化求值、端口展开、候选绑定枚举、代表主类型（pivot）与稳定签名 ID 生成。
 * 供求解器、节点工厂与兼容连线校验共享。
 */

import { argumentKeys, components, type MathType, type ScalarType, type Width } from '../math'
import {
  DIM_1,
  DIM_VEC,
  SCALAR_F32,
  bitsToDims,
  bitsToScalars,
  decomposeMathType,
  dimToBit,
  makeMathType,
  scalarToBit,
  type ConcreteBindings,
  type DimExpr,
  type GenericClause,
  type GenWidth,
  type ScalarExpr,
  type TypeExpr,
  type TypeScheme,
  type VarEnv,
} from './TypeAst'
import { evalDimMask, evalScalarMask, unifyTypeExprs } from './TypeUnifier'

/** 在具体绑定下解析单个维度表达式的确定维数。 */
function evalConcreteDim(dim: DimExpr, bindings: ConcreteBindings): GenWidth {
  if (dim.kind === 'dimConst') return dim.value
  if (dim.kind === 'dimVar') return bindings.dims.get(dim.name) ?? 2
  return bitsToDims(dim.mask)[0] ?? 2
}

/** 在具体绑定下解析单个标量表达式的确定标量类型。 */
function evalConcreteScalar(scalar: ScalarExpr, bindings: ConcreteBindings): ScalarType {
  if (scalar.kind === 'scalarConst') return scalar.value
  if (scalar.kind === 'scalarVar') return bindings.scalars.get(scalar.name) ?? 'scalar'
  return bitsToScalars(scalar.mask)[0] ?? 'scalar'
}

/**
 * 将 `TypeExpr` 在具体绑定下求值为单个 `MathType`。
 * 对于联合类型（如 `T | gen<N, T>` 或 `f32 | vec<3, f32>`），优先取非标量主分支作为端口可编辑参数的默认类型。
 */
export function evaluateTypeExpr(expr: TypeExpr, bindings: ConcreteBindings): MathType {
  switch (expr.kind) {
    case 'scalar':
      return evalConcreteScalar(expr.scalar, bindings)
    case 'vec':
      return makeMathType('vec', evalConcreteDim(expr.dim, bindings), evalConcreteScalar(expr.scalar, bindings))
    case 'gen': {
      const d = evalConcreteDim(expr.dim, bindings)
      const s = evalConcreteScalar(expr.scalar, bindings)
      return makeMathType(d === 1 ? 'scalar' : 'vec', d, s)
    }
    case 'mat':
      return makeMathType('mat', evalConcreteDim(expr.dim, bindings), 'scalar')
    case 'union': {
      // 优先选择矩阵/向量分支，保持参数槽位的完整维度编辑能力
      const preferred =
        expr.branches.find(b => b.kind === 'mat') ??
        expr.branches.find(b => b.kind === 'vec') ??
        expr.branches.find(b => b.kind === 'gen') ??
        expr.branches[0]!
      return evaluateTypeExpr(preferred, bindings)
    }
    case 'tuple':
      return evaluateTypeExpr(expr.elem, bindings)
    case 'void':
      return 'scalar'
  }
}

/** 在具体绑定下展开单条泛型子句的全部具体输入/输出端口（包含变长 `Tuple` 展开）。 */
export function instantiateClausePorts(
  clause: GenericClause,
  bindings: ConcreteBindings,
): {
  inputs: { key: string; type: MathType; laneIndex?: number }[]
  outputs: { key?: string; type: MathType; laneIndex?: number }[]
} {
  const inputs: { key: string; type: MathType; laneIndex?: number }[] = []
  for (const port of clause.inputs) {
    if (port.variadic && port.type.kind === 'tuple') {
      const count = evalConcreteDim(port.type.dim, bindings)
      const elemType = evaluateTypeExpr(port.type.elem, bindings)
      for (let i = 0; i < count; i++) {
        inputs.push({ key: argumentKeys[i]!, type: elemType, laneIndex: i })
      }
    } else if (port.key !== undefined) {
      inputs.push({ key: port.key, type: evaluateTypeExpr(port.type, bindings) })
    }
  }

  const outputs: { key?: string; type: MathType; laneIndex?: number }[] = []
  for (const port of clause.outputs) {
    if (port.variadic && port.type.kind === 'tuple') {
      const count = evalConcreteDim(port.type.dim, bindings)
      const elemType = evaluateTypeExpr(port.type.elem, bindings)
      const isMatrixCols = port.type.elem.kind === 'vec'
      for (let i = 0; i < count; i++) {
        outputs.push({
          key: isMatrixCols ? `c${i}` : components[i]!,
          type: elemType,
          laneIndex: i,
        })
      }
    } else {
      outputs.push({
        ...(port.key !== undefined ? { key: port.key } : {}),
        type: evaluateTypeExpr(port.type, bindings),
      })
    }
  }

  return { inputs, outputs }
}

/** 按指定变量域（未传时取子句初始声明掩码）深度优先枚举单条子句的全部具体绑定。 */
export function enumerateClauseBindings(
  clauseIndex: number,
  clause: GenericClause,
  env?: VarEnv,
): ConcreteBindings[] {
  const results: ConcreteBindings[] = []
  const params = clause.typeParams

  function dfs(i: number, dims: Map<string, GenWidth>, scalars: Map<string, ScalarType>): void {
    if (i === params.length) {
      results.push({ clauseIndex, dims: new Map(dims), scalars: new Map(scalars) })
      return
    }
    const tp = params[i]!
    const mask = env?.get(tp.name) ?? tp.mask
    if (tp.paramKind === 'dim') {
      for (const d of bitsToDims(mask)) {
        dims.set(tp.name, d)
        dfs(i + 1, dims, scalars)
      }
      dims.delete(tp.name)
    } else {
      for (const s of bitsToScalars(mask)) {
        scalars.set(tp.name, s)
        dfs(i + 1, dims, scalars)
      }
      scalars.delete(tp.name)
    }
  }

  dfs(0, new Map(), new Map())
  return results
}

/** 枚举整个 `TypeScheme` 所有子句的合法具体绑定列表（供可手选签名与存档查找按需使用）。 */
export function enumerateSchemeBindings(scheme: TypeScheme): ConcreteBindings[] {
  const out: ConcreteBindings[] = []
  for (let idx = 0; idx < scheme.clauses.length; idx++) {
    out.push(...enumerateClauseBindings(idx, scheme.clauses[idx]!))
  }
  return out
}

/** 检查某个具体 `MathType` 能否合法匹配单态化后端口的 `TypeExpr`（用于兼容既有连线校验）。 */
export function concreteMatchesPortExpr(
  emitted: MathType,
  portExpr: TypeExpr,
  bindings: ConcreteBindings,
): boolean {
  const { shape, dim, scalar } = decomposeMathType(emitted)
  const emittedExpr: TypeExpr =
    shape === 'mat'
      ? { kind: 'mat', dim: { kind: 'dimConst', value: dim } }
      : shape === 'vec'
        ? { kind: 'vec', dim: { kind: 'dimConst', value: dim }, scalar: { kind: 'scalarConst', value: scalar } }
        : { kind: 'scalar', scalar: { kind: 'scalarConst', value: scalar } }

  const fixedEnv: VarEnv = new Map()
  for (const [k, v] of bindings.dims) fixedEnv.set(k, dimToBit(v))
  for (const [k, v] of bindings.scalars) fixedEnv.set(k, scalarToBit(v))
  return unifyTypeExprs(emittedExpr, new Map(), portExpr, fixedEnv).ok
}

/** 提取一条具体绑定在聚合维度上的代表主类型（pivot），用于签名 ID 生成与偏好距离排序。 */
export function bindingPivot(
  clause: GenericClause,
  bindings: ConcreteBindings,
  inputs: readonly { key: string; type: MathType }[],
  outputs: readonly { key?: string; type: MathType }[],
): MathType | undefined {
  if (clause.variadicOutputs && clause.inputs[0]) {
    return evaluateTypeExpr(clause.inputs[0].type, bindings)
  }
  if (clause.variadicInputs && outputs[0]) {
    return outputs[0].type
  }
  const hasVecOrMatInput = inputs.find(p => decomposeMathType(p.type).shape !== 'scalar')
  if (outputs.length > 0 && outputs.every(o => decomposeMathType(o.type).shape === 'scalar') && hasVecOrMatInput) {
    return hasVecOrMatInput.type
  }
  return outputs[0]?.type ?? inputs[0]?.type
}

/**
 * 构造与既有存档格式完全兼容的稳定 `signatureId`：
 * 1. 单态固定签名返回 `'default'`；
 * 2. 变长端口/显式 pivot 模式返回代表主类型；
 * 3. 输入输出同型时简写为输出类型（如 `'uv'`/`'color'`）；
 * 4. 其余异构签名采用 `in1,in2->out` 规范形式。
 */
export function canonicalSignatureId(
  clause: GenericClause,
  totalClauses: number,
  inputs: readonly { key: string; type: MathType }[],
  outputs: readonly { key?: string; type: MathType }[],
  pivot?: MathType,
  customId?: 'pivot' | 'default',
): string {
  if (customId === 'default' || (totalClauses === 1 && clause.typeParams.length === 0)) {
    return 'default'
  }
  if (customId === 'pivot' && pivot) return pivot
  if (clause.variadicInputs || clause.variadicOutputs) {
    return pivot ?? outputs[0]?.type ?? inputs[0]?.type ?? 'default'
  }
  const out = outputs[0]?.type
  if (out && inputs.length > 0 && inputs.every(p => p.type === out)) {
    return out
  }
  if (outputs.length > 1 && pivot) return pivot
  return `${inputs.map(p => p.type).join(',')}->${out ?? 'void'}`
}

/** 在指定变量域环境下聚合推导表达式允许的维度掩码、标量掩码与整体形态。 */
export function concreteTypeFromMask(
  expr: TypeExpr,
  env: VarEnv,
): { dimMask: number; scalarMask: number; shape: 'scalar' | 'vec' | 'mat' | 'mixed' } {
  switch (expr.kind) {
    case 'scalar':
      return { dimMask: DIM_1, scalarMask: evalScalarMask(expr.scalar, env), shape: 'scalar' }
    case 'vec':
      return { dimMask: evalDimMask(expr.dim, env) & DIM_VEC, scalarMask: evalScalarMask(expr.scalar, env), shape: 'vec' }
    case 'gen':
      return { dimMask: evalDimMask(expr.dim, env), scalarMask: evalScalarMask(expr.scalar, env), shape: 'mixed' }
    case 'mat':
      return { dimMask: evalDimMask(expr.dim, env) & DIM_VEC, scalarMask: SCALAR_F32, shape: 'mat' }
    case 'union': {
      let dm = 0
      let sm = 0
      for (const b of expr.branches) {
        const sub = concreteTypeFromMask(b, env)
        dm |= sub.dimMask
        sm |= sub.scalarMask
      }
      return { dimMask: dm, scalarMask: sm, shape: 'mixed' }
    }
    default:
      return { dimMask: 0, scalarMask: 0, shape: 'mixed' }
  }
}

/** 类型守卫：判断泛维度取值 `n` 是否属于向量/方阵宽度（2、3、4）。 */
export function isWidth(n: GenWidth): n is Width {
  return n >= 2
}
