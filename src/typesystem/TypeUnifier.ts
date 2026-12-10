/**
 * 位掩码驱动的泛型类型表达式双向合一器与变长元组端口解析器。
 * 在无需展开重载表的前提下收窄变量域位掩码，保留所有合法联合分支的解空间。
 */

import { argumentKeys, components } from '../math'
import { sharperFailure, type UnifyFailureKind } from './ImplicitConversion'
import {
  DIM_1,
  DIM_2,
  DIM_3,
  DIM_4,
  DIM_VEC,
  cloneEnv,
  dimToBit,
  scalarToBit,
  type DimExpr,
  type GenericClause,
  type ScalarExpr,
  type TypeExpr,
  type VarEnv,
} from './TypeAst'

/** 双向合一结果：成功时返回收窄后的双侧变量环境与命中的输入联合分支下标。 */
export type UnifyResult =
  | {
      readonly ok: true
      readonly outEnv: VarEnv
      readonly inEnv: VarEnv
      /** 若入参为联合类型，记录命中的所有合法分支下标。 */
      readonly matchedBranches: readonly number[]
    }
  | {
      readonly ok: false
      readonly reason: UnifyFailureKind
    }

/** 在给定变量环境下读取维度表达式的位掩码。 */
export function evalDimMask(dim: DimExpr, env: VarEnv): number {
  switch (dim.kind) {
    case 'dimConst':
      return dimToBit(dim.value)
    case 'dimVar':
      return env.get(dim.name) ?? 0
    case 'dimMask':
      return dim.mask
  }
}

/** 在给定变量环境下读取标量表达式的位掩码。 */
export function evalScalarMask(scalar: ScalarExpr, env: VarEnv): number {
  switch (scalar.kind) {
    case 'scalarConst':
      return scalarToBit(scalar.value)
    case 'scalarVar':
      return env.get(scalar.name) ?? 0
    case 'scalarMask':
      return scalar.mask
  }
}

/** 若维度表达式为变量引用，将收窄后的位掩码写回环境。 */
function writeDimMask(dim: DimExpr, env: VarEnv, mask: number): void {
  if (dim.kind === 'dimVar') env.set(dim.name, mask)
}

/** 若标量表达式为变量引用，将收窄后的位掩码写回环境。 */
function writeScalarMask(scalar: ScalarExpr, env: VarEnv, mask: number): void {
  if (scalar.kind === 'scalarVar') env.set(scalar.name, mask)
}

/** 对两侧维度表达式求交并回写各自变量域；交集为空时返回 `false`。 */
function unifyDimPair(a: DimExpr, envA: VarEnv, b: DimExpr, envB: VarEnv, extraMask = DIM_1 | DIM_VEC): boolean {
  const m = evalDimMask(a, envA) & evalDimMask(b, envB) & extraMask
  if (m === 0) return false
  writeDimMask(a, envA, m)
  writeDimMask(b, envB, m)
  return true
}

/** 对两侧标量表达式求交并回写各自变量域；交集为空时返回 `false`。 */
function unifyScalarPair(a: ScalarExpr, envA: VarEnv, b: ScalarExpr, envB: VarEnv): boolean {
  const m = evalScalarMask(a, envA) & evalScalarMask(b, envB)
  if (m === 0) return false
  writeScalarMask(a, envA, m)
  writeScalarMask(b, envB, m)
  return true
}

/**
 * 合一对不含顶层 `union` 的原子 `TypeExpr`：
 * 覆盖 `scalar/vec/mat/gen` 之间的全部合法配对矩阵，并返回精确的失败分类。
 */
function unifyAtomic(outExpr: TypeExpr, baseOutEnv: VarEnv, inExpr: TypeExpr, baseInEnv: VarEnv): UnifyResult {
  const outEnv = cloneEnv(baseOutEnv)
  const inEnv = cloneEnv(baseInEnv)

  if (outExpr.kind === 'void' || inExpr.kind === 'void' || outExpr.kind === 'tuple' || inExpr.kind === 'tuple') {
    return { ok: false, reason: 'SHAPE_MISMATCH' }
  }

  // scalar ~ scalar
  if (outExpr.kind === 'scalar' && inExpr.kind === 'scalar') {
    return unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)
      ? { ok: true, outEnv, inEnv, matchedBranches: [0] }
      : { ok: false, reason: 'SCALAR_MISMATCH' }
  }

  // vec ~ vec（维度须落在 2..4）
  if (outExpr.kind === 'vec' && inExpr.kind === 'vec') {
    const dimOk = unifyDimPair(outExpr.dim, outEnv, inExpr.dim, inEnv, DIM_VEC)
    const scalarOk = unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)
    if (!dimOk) return { ok: false, reason: 'DIM_MISMATCH' }
    if (!scalarOk) return { ok: false, reason: 'SCALAR_MISMATCH' }
    return { ok: true, outEnv, inEnv, matchedBranches: [0] }
  }

  // mat ~ mat（阶数须落在 2..4）
  if (outExpr.kind === 'mat' && inExpr.kind === 'mat') {
    return unifyDimPair(outExpr.dim, outEnv, inExpr.dim, inEnv, DIM_VEC)
      ? { ok: true, outEnv, inEnv, matchedBranches: [0] }
      : { ok: false, reason: 'DIM_MISMATCH' }
  }

  // gen ~ scalar（强制 gen 的维度收敛到 DIM_1）
  if (outExpr.kind === 'gen' && inExpr.kind === 'scalar') {
    const d = evalDimMask(outExpr.dim, outEnv) & DIM_1
    if (d === 0) return { ok: false, reason: 'SHAPE_MISMATCH' }
    writeDimMask(outExpr.dim, outEnv, d)
    if (!unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)) {
      return { ok: false, reason: 'SCALAR_MISMATCH' }
    }
    return { ok: true, outEnv, inEnv, matchedBranches: [0] }
  }

  // scalar ~ gen（强制 gen 的维度收敛到 DIM_1）
  if (outExpr.kind === 'scalar' && inExpr.kind === 'gen') {
    const d = evalDimMask(inExpr.dim, inEnv) & DIM_1
    if (d === 0) return { ok: false, reason: 'SHAPE_MISMATCH' }
    writeDimMask(inExpr.dim, inEnv, d)
    if (!unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)) {
      return { ok: false, reason: 'SCALAR_MISMATCH' }
    }
    return { ok: true, outEnv, inEnv, matchedBranches: [0] }
  }

  // gen ~ vec / vec ~ gen（交集限定于向量维度 DIM_VEC）
  if (outExpr.kind === 'gen' && inExpr.kind === 'vec') {
    const dimOk = unifyDimPair(outExpr.dim, outEnv, inExpr.dim, inEnv, DIM_VEC)
    const scalarOk = unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)
    if (!dimOk) return { ok: false, reason: 'DIM_MISMATCH' }
    if (!scalarOk) return { ok: false, reason: 'SCALAR_MISMATCH' }
    return { ok: true, outEnv, inEnv, matchedBranches: [0] }
  }
  if (outExpr.kind === 'vec' && inExpr.kind === 'gen') {
    const dimOk = unifyDimPair(outExpr.dim, outEnv, inExpr.dim, inEnv, DIM_VEC)
    const scalarOk = unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)
    if (!dimOk) return { ok: false, reason: 'DIM_MISMATCH' }
    if (!scalarOk) return { ok: false, reason: 'SCALAR_MISMATCH' }
    return { ok: true, outEnv, inEnv, matchedBranches: [0] }
  }

  // gen ~ gen（标量与向量全维度求交）
  if (outExpr.kind === 'gen' && inExpr.kind === 'gen') {
    const dimOk = unifyDimPair(outExpr.dim, outEnv, inExpr.dim, inEnv)
    const scalarOk = unifyScalarPair(outExpr.scalar, outEnv, inExpr.scalar, inEnv)
    if (!dimOk) return { ok: false, reason: 'DIM_MISMATCH' }
    if (!scalarOk) return { ok: false, reason: 'SCALAR_MISMATCH' }
    return { ok: true, outEnv, inEnv, matchedBranches: [0] }
  }

  return { ok: false, reason: 'SHAPE_MISMATCH' }
}

/** 对多个可行分支的变量域环境逐键按位求并，保留完整解空间。 */
function joinEnvs(envs: readonly VarEnv[]): VarEnv {
  const joined: VarEnv = new Map()
  for (const env of envs) {
    for (const [k, v] of env) joined.set(k, (joined.get(k) ?? 0) | v)
  }
  return joined
}

/**
 * 双向合一两个 `TypeExpr`（支持单侧或双侧联合类型）。
 * 若存在多个可行联合分支，对可行分支的变量位掩码求并，保留全部合法解空间。
 */
export function unifyTypeExprs(
  outExpr: TypeExpr,
  outEnv: VarEnv,
  inExpr: TypeExpr,
  inEnv: VarEnv,
): UnifyResult {
  const outBranches = outExpr.kind === 'union' ? outExpr.branches : [outExpr]
  const inBranches = inExpr.kind === 'union' ? inExpr.branches : [inExpr]

  const okOutEnvs: VarEnv[] = []
  const okInEnvs: VarEnv[] = []
  const matchedBranches = new Set<number>()
  let bestErr: UnifyFailureKind | null = null

  for (const ob of outBranches) {
    for (let j = 0; j < inBranches.length; j++) {
      const res = unifyAtomic(ob, outEnv, inBranches[j]!, inEnv)
      if (res.ok) {
        okOutEnvs.push(res.outEnv)
        okInEnvs.push(res.inEnv)
        matchedBranches.add(j)
      } else {
        bestErr = sharperFailure(bestErr, res.reason)
      }
    }
  }

  if (okOutEnvs.length === 0) {
    return { ok: false, reason: bestErr ?? 'SHAPE_MISMATCH' }
  }

  return {
    ok: true,
    outEnv: joinEnvs(okOutEnvs),
    inEnv: joinEnvs(okInEnvs),
    matchedBranches: [...matchedBranches],
  }
}

/** 根据变长元组端口键解析分量下标（输入用 `a..d`，向量输出用 `x..w`，矩阵列输出用 `c0..c3`）。 */
function variadicLaneIndex(key: string | undefined, direction: 'in' | 'out', elem: TypeExpr): number {
  if (key === undefined) return -1
  if (direction === 'in') return (argumentKeys as readonly string[]).indexOf(key)
  if (elem.kind === 'vec') {
    const m = key.match(/^c([0-3])$/)
    return m ? Number(m[1]) : -1
  }
  return (components as readonly string[]).indexOf(key)
}

/** 生成满足 `N >= minDim` 约束的维度位掩码。 */
function minDimMask(minDim: number): number {
  let mask = 0
  if (minDim <= 1) mask |= DIM_1
  if (minDim <= 2) mask |= DIM_2
  if (minDim <= 3) mask |= DIM_3
  if (minDim <= 4) mask |= DIM_4
  return mask
}

/**
 * 解析子句中指定端口的 `TypeExpr`（同时处理普通命名端口与变长 `Tuple<N, Elem>` 端口）。
 * 若端口访问第 `k` 个变长分量，同时将 `N` 收窄为 `N >= k + 1`。
 */
export function resolveClausePort(
  clause: GenericClause,
  direction: 'in' | 'out',
  portKey: string | undefined,
  baseEnv: VarEnv,
): { expr: TypeExpr; env: VarEnv } | null {
  const ports = direction === 'in' ? clause.inputs : clause.outputs
  const exact = ports.find(p => !p.variadic && p.key === portKey)
  if (exact) return { expr: exact.type, env: cloneEnv(baseEnv) }

  const variadic = ports.find(p => p.variadic && p.type.kind === 'tuple')
  if (!variadic || variadic.type.kind !== 'tuple') return null

  const laneIdx = variadicLaneIndex(portKey, direction, variadic.type.elem)
  if (laneIdx < 0) return null

  const env = cloneEnv(baseEnv)
  const reqMask = minDimMask(laneIdx + 1) & DIM_VEC
  const nextDim = evalDimMask(variadic.type.dim, env) & reqMask
  if (nextDim === 0) return null
  writeDimMask(variadic.type.dim, env, nextDim)
  return { expr: variadic.type.elem, env }
}

/** 检查表达式在当前位掩码环境下是否必定为纯标量（无任何向量/矩阵可能）。 */
export function isStrictlyScalarInEnv(expr: TypeExpr, env: VarEnv): boolean {
  switch (expr.kind) {
    case 'scalar':
      return true
    case 'gen':
      return evalDimMask(expr.dim, env) === DIM_1
    case 'union':
      return expr.branches.every(b => isStrictlyScalarInEnv(b, env))
    default:
      return false
  }
}

/** 判断一条泛型子句是否属于「含标量广播联合参数的 gen 子句」（用于严格 WGSL 全标量输入守卫）。 */
export function hasGenBroadcastUnion(clause: GenericClause): boolean {
  if (clause.outputs.length !== 1) return false
  const out = clause.outputs[0]!.type
  if (out.kind !== 'gen') return false
  return clause.inputs.some(
    p => p.type.kind === 'union' && p.type.branches.some(b => b.kind === 'scalar') && p.type.branches.some(b => b.kind === 'gen'),
  )
}
