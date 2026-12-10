/**
 * 泛型类型系统的位掩码常量、语法树（AST）节点与变量域环境定义。
 * 使用 4 位整数位掩码表示维度（1..4）与标量族（f32/i32/u32/bool），
 * 使类型合一退化为常数时间的按位与运算，无需展开笛卡尔重载表。
 */

import {
  laneCount,
  laneType,
  matrixSize,
  matrixTypes,
  type MathType,
  type ScalarType,
  type Width,
} from '../math'

/** 维度位掩码常量（bit0=1 标量，bit1=2，bit2=3，bit3=4）。 */
export const DIM_1 = 1
export const DIM_2 = 2
export const DIM_3 = 4
export const DIM_4 = 8
/** 向量/方阵维度掩码（2 | 3 | 4）。 */
export const DIM_VEC = DIM_2 | DIM_3 | DIM_4
/** 泛维度掩码（1 | 2 | 3 | 4，兼容标量与向量）。 */
export const DIM_GEN = DIM_1 | DIM_2 | DIM_3 | DIM_4

/** 标量类型位掩码常量（bit0=f32，bit1=i32，bit2=u32，bit3=bool）。 */
export const SCALAR_F32 = 1
export const SCALAR_I32 = 2
export const SCALAR_U32 = 4
export const SCALAR_BOOL = 8
/** 整数族掩码（i32 | u32）。 */
export const SCALAR_INT = SCALAR_I32 | SCALAR_U32
/** 有符号数值族掩码（f32 | i32）。 */
export const SCALAR_SIGNED = SCALAR_F32 | SCALAR_I32
/** 数值族掩码（f32 | i32 | u32，不含 bool）。 */
export const SCALAR_NUM = SCALAR_F32 | SCALAR_I32 | SCALAR_U32
/** 整数与布尔族掩码（i32 | u32 | bool）。 */
export const SCALAR_INT_BOOL = SCALAR_I32 | SCALAR_U32 | SCALAR_BOOL
/** 全量标量族掩码（f32 | i32 | u32 | bool）。 */
export const SCALAR_ALL = SCALAR_F32 | SCALAR_I32 | SCALAR_U32 | SCALAR_BOOL

/** 泛型维度取值（1 表示标量，2/3/4 表示向量或方阵维数）。 */
export type GenWidth = 1 | Width

/** 有序维度枚举列表。 */
export const ALL_DIMS: readonly GenWidth[] = [1, 2, 3, 4]
/** 有序向量/方阵维度列表。 */
export const VEC_DIMS: readonly Width[] = [2, 3, 4]
/** 有序标量类型列表。 */
export const ALL_SCALARS: readonly ScalarType[] = ['scalar', 'int', 'uint', 'bool']

/** 将维度值（1..4）转换为对应的单个位掩码。 */
export function dimToBit(dim: GenWidth): number {
  return 1 << (dim - 1)
}

/** 将标量类型转换为对应的单个位掩码。 */
export function scalarToBit(scalar: ScalarType): number {
  switch (scalar) {
    case 'scalar':
      return SCALAR_F32
    case 'int':
      return SCALAR_I32
    case 'uint':
      return SCALAR_U32
    case 'bool':
      return SCALAR_BOOL
  }
}

/** 将维度位掩码展开为有序的维度值数组。 */
export function bitsToDims(mask: number): GenWidth[] {
  const out: GenWidth[] = []
  if (mask & DIM_1) out.push(1)
  if (mask & DIM_2) out.push(2)
  if (mask & DIM_3) out.push(3)
  if (mask & DIM_4) out.push(4)
  return out
}

/** 将标量位掩码展开为有序的标量类型数组。 */
export function bitsToScalars(mask: number): ScalarType[] {
  const out: ScalarType[] = []
  if (mask & SCALAR_F32) out.push('scalar')
  if (mask & SCALAR_I32) out.push('int')
  if (mask & SCALAR_U32) out.push('uint')
  if (mask & SCALAR_BOOL) out.push('bool')
  return out
}

/** 判断位掩码是否恰好只包含一个置位（即已收敛为唯一取值）。 */
export function isSingleBit(mask: number): boolean {
  return mask !== 0 && (mask & (mask - 1)) === 0
}

/** 若维度掩码已收敛为唯一维度则返回该维度，否则返回 `null`。 */
export function singleDimOf(mask: number): GenWidth | null {
  if (!isSingleBit(mask)) return null
  if (mask === DIM_1) return 1
  if (mask === DIM_2) return 2
  if (mask === DIM_3) return 3
  if (mask === DIM_4) return 4
  return null
}

/** 若标量掩码已收敛为唯一标量类型则返回该类型，否则返回 `null`。 */
export function singleScalarOf(mask: number): ScalarType | null {
  if (!isSingleBit(mask)) return null
  if (mask === SCALAR_F32) return 'scalar'
  if (mask === SCALAR_I32) return 'int'
  if (mask === SCALAR_U32) return 'uint'
  if (mask === SCALAR_BOOL) return 'bool'
  return null
}

/** 由形状、维度与元素标量类型合成对应的具体 `MathType`。 */
export function makeMathType(shape: 'scalar' | 'vec' | 'mat', dim: GenWidth, scalar: ScalarType): MathType {
  if (shape === 'mat') return matrixTypes[dim as Width]
  if (shape === 'scalar' || dim === 1) return scalar
  if (scalar === 'scalar') return dim === 2 ? 'uv' : dim === 3 ? 'color' : 'vec4'
  const prefix = scalar === 'int' ? 'ivec' : scalar === 'uint' ? 'uvec' : 'bvec'
  return `${prefix}${dim}` as MathType
}

/** 将具体 `MathType` 拆解为形状、维度与元素标量三元组。 */
export function decomposeMathType(type: MathType): { shape: 'scalar' | 'vec' | 'mat'; dim: GenWidth; scalar: ScalarType } {
  const m = matrixSize(type)
  if (m) return { shape: 'mat', dim: m, scalar: 'scalar' }
  const count = laneCount(type) as GenWidth
  return { shape: count === 1 ? 'scalar' : 'vec', dim: count, scalar: laneType(type) }
}

// ── 泛型类型表达式 AST ─────────────────────────────────────────────────────────

/** 维度表达式：具体常量、泛型维度变量或内联维度掩码。 */
export type DimExpr =
  | { readonly kind: 'dimConst'; readonly value: GenWidth }
  | { readonly kind: 'dimVar'; readonly name: string }
  | { readonly kind: 'dimMask'; readonly mask: number }

/** 标量表达式：具体标量、泛型标量变量或内联标量族掩码。 */
export type ScalarExpr =
  | { readonly kind: 'scalarConst'; readonly value: ScalarType }
  | { readonly kind: 'scalarVar'; readonly name: string }
  | { readonly kind: 'scalarMask'; readonly mask: number }

/** 端口泛型类型表达式 AST。 */
export type TypeExpr =
  | { readonly kind: 'scalar'; readonly scalar: ScalarExpr }
  | { readonly kind: 'vec'; readonly dim: DimExpr; readonly scalar: ScalarExpr }
  | { readonly kind: 'gen'; readonly dim: DimExpr; readonly scalar: ScalarExpr }
  | { readonly kind: 'mat'; readonly dim: DimExpr }
  | { readonly kind: 'union'; readonly branches: readonly TypeExpr[] }
  | { readonly kind: 'tuple'; readonly dim: DimExpr; readonly elem: TypeExpr }
  | { readonly kind: 'void' }

/** 泛型子句头部的单个类型参数声明（如 `N extends 2 | 3`、`T extends Num`）。 */
export interface TypeParamDecl {
  readonly name: string
  readonly paramKind: 'dim' | 'scalar'
  readonly mask: number
}

/** 泛型子句中的单个输入或输出端口声明。 */
export interface ClausePort {
  readonly key?: string | undefined
  readonly type: TypeExpr
  /** 为真时表示按 `Tuple<N, Elem>` 展开为 N 个独立端口。 */
  readonly variadic?: boolean | undefined
}

/** 单条类 TS 泛型重载子句（例如 `<N, T extends Num>(a: vec<N, T>, b: T | vec<N, T>): vec<N, T>`）。 */
export interface GenericClause {
  readonly index: number
  readonly source: string
  readonly typeParams: readonly TypeParamDecl[]
  readonly inputs: readonly ClausePort[]
  readonly outputs: readonly ClausePort[]
  readonly variadicInputs: boolean
  readonly variadicOutputs: boolean
}

/** 节点完整类型方案（1 至若干条泛型子句，不预展开笛卡尔重载表）。 */
export interface TypeScheme {
  readonly clauses: readonly GenericClause[]
  /** 可选：默认优先绑定的主类型（例如 `wgsl.value` 保留 `int` 为默认首态以兼容旧存档）。 */
  readonly preferredFirst?: MathType | undefined
}

/** 变量域环境：记录每个类型参数当前剩余合法位掩码。 */
export type VarEnv = Map<string, number>

/** 具体绑定表：单态化后每个类型参数均已坍缩为唯一取值。 */
export interface ConcreteBindings {
  readonly clauseIndex: number
  readonly dims: ReadonlyMap<string, GenWidth>
  readonly scalars: ReadonlyMap<string, ScalarType>
}

/** 浅拷贝变量域环境，供分支合一或试探求解隔离状态。 */
export function cloneEnv(env: VarEnv): VarEnv {
  return new Map(env)
}

/** 按泛型子句的初始类型参数声明构建变量域环境。 */
export function initClauseEnv(clause: GenericClause): VarEnv {
  const env: VarEnv = new Map()
  for (const tp of clause.typeParams) env.set(tp.name, tp.mask)
  return env
}
