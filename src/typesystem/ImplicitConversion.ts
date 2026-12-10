/**
 * 具体数学类型之间的隐式转换规则判定与失败原因优先级排序。
 * 统一被类型合一器、求解器候选评分与端口连线兼容性检查复用。
 */

import type { MathType, ScalarType } from '../math'
import { decomposeMathType } from './TypeAst'

/** 端口合一失败的细粒度原因分类。 */
export type UnifyFailureKind = 'SHAPE_MISMATCH' | 'DIM_MISMATCH' | 'SCALAR_MISMATCH' | 'PORT_MISSING'

/** 具体类型隐式转换评估结果（记录是否精确匹配、标量广播、数值互转及是否有损降级）。 */
export interface ImplicitConversion {
  readonly ok: boolean
  readonly exact: boolean
  /** `gen<1>` 标量扩展到各分量相同的 `gen<N>` 向量。 */
  readonly splat: boolean
  /** `f32 / i32 / u32` 数值类型互转（不含 `bool`）。 */
  readonly numericCast: boolean
  /** 是否有损/降级数值转换（如 `f32 -> i32/u32` 或 `i32 -> u32`）。 */
  readonly narrowing: boolean
  readonly reason?: UnifyFailureKind
}

/** 数值精度等级表：值越高精度越宽，向更低等级转换视为有损降级（`narrowing`）。 */
const NUMERIC_RANK: Record<ScalarType, number> = {
  scalar: 2,
  int: 1,
  uint: 0,
  bool: -1,
}

/** 错误具体度排序：标量冲突最具体，其次是维度冲突、形状冲突、端口缺失。 */
const FAILURE_RANK: Record<UnifyFailureKind, number> = {
  SCALAR_MISMATCH: 3,
  DIM_MISMATCH: 2,
  SHAPE_MISMATCH: 1,
  PORT_MISSING: 0,
}

/** 在多个失败分支中保留最具诊断价值的冲突原因。 */
export function sharperFailure(a: UnifyFailureKind | null, b: UnifyFailureKind): UnifyFailureKind {
  if (!a) return b
  return FAILURE_RANK[b] > FAILURE_RANK[a] ? b : a
}

/**
 * 判断源具体类型 `from` 能否通过精确匹配或合法隐式转换接入目标具体类型 `to`：
 * - 允许 `gen<1>` 扩展到各分量相同的 `gen<N>`（含 `bool -> vec<N, bool>`）；
 * - 允许数值类型 `f32 / i32 / u32` 互转（不含 `bool`），并可与标量扩展组合；
 * - 禁止向量缩窄、不同多维向量混接（如 `vec2 -> vec3`）、标量转矩阵及涉及 `bool` 的数值互转。
 */
export function evaluateImplicitConversion(from: MathType, to: MathType): ImplicitConversion {
  if (from === to) {
    return { ok: true, exact: true, splat: false, numericCast: false, narrowing: false }
  }
  const f = decomposeMathType(from)
  const t = decomposeMathType(to)

  if (f.shape === 'mat' || t.shape === 'mat') {
    if (f.shape !== t.shape) {
      return { ok: false, exact: false, splat: false, numericCast: false, narrowing: false, reason: 'SHAPE_MISMATCH' }
    }
    return { ok: false, exact: false, splat: false, numericCast: false, narrowing: false, reason: 'DIM_MISMATCH' }
  }

  const sameDim = f.dim === t.dim
  const splat = f.dim === 1 && t.dim >= 2
  if (!sameDim && !splat) {
    const reason: UnifyFailureKind = f.dim >= 2 && t.dim === 1 ? 'SHAPE_MISMATCH' : 'DIM_MISMATCH'
    return { ok: false, exact: false, splat: false, numericCast: false, narrowing: false, reason }
  }

  const sameScalar = f.scalar === t.scalar
  const bothNumeric = f.scalar !== 'bool' && t.scalar !== 'bool'
  if (!sameScalar && !bothNumeric) {
    return { ok: false, exact: false, splat: false, numericCast: false, narrowing: false, reason: 'SCALAR_MISMATCH' }
  }

  const numericCast = !sameScalar
  const narrowing = numericCast && NUMERIC_RANK[t.scalar] < NUMERIC_RANK[f.scalar]
  return { ok: true, exact: false, splat, numericCast, narrowing }
}
