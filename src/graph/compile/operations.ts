import type { components, MathSpec, MathType, MatrixType, VectorType } from '../../math/types'

export type ComponentKey = (typeof components)[number]
export type Binary<T> = (a: T | number, b: T | number) => T
export type Unary<T> = (a: T | number) => T

const SPLIT_OUTPUT = Symbol('splitOutput')

/**
 * 仅拆分节点（向量拆分 / 矩阵拆分）返回多通道输出：
 * - `value` 为完整原生值，用于节点缩略图预览；
 * - `lanes` 按输出端口键索引（向量为 x/y/z/w，矩阵为 c0/c1/c2/c3），供下游按端口键读取。
 */
export interface SplitOutput<T> {
  readonly [SPLIT_OUTPUT]: true
  readonly value: T
  readonly lanes: Readonly<Record<string, T>>
}

export type NodeOutput<T> = T | SplitOutput<T>

export function splitOutput<T>(value: T, lanes: Readonly<Record<string, T>>): SplitOutput<T> {
  return { [SPLIT_OUTPUT]: true, value, lanes }
}

export function isSplitOutput<T>(output: NodeOutput<T>): output is SplitOutput<T> {
  return typeof output === 'object' && output !== null && SPLIT_OUTPUT in output
}

/**
 * 节点编译层面向着色器表达式后端的原语集合。
 * 所有单输出节点直接传递强类型原生值 T（标量 / 向量 / 方阵），不再使用全局标量槽数组。
 */
export interface ShaderOps<T> {
  n: (value: number) => T
  zero: (type: MathType) => T
  let: (value: T) => T
  vec: (type: VectorType, ...components: T[]) => T
  mat: (type: MatrixType, ...elements: T[]) => T
  comp: (vector: T, key: ComponentKey) => T
  col: (matrix: T, index: number) => T
  param: (nodeId: string, key: string, value: number, channel?: number, valueType?: MathType) => T
  math: (operation: MathSpec, args: T[]) => T
  add: Binary<T>
  sub: Binary<T>
  mul: Binary<T>
  div: Binary<T>
  min: Binary<T>
  max: Binary<T>
  pow: Binary<T>
  fract: Unary<T>
  floor: Unary<T>
  abs: Unary<T>
  sin: Unary<T>
  cos: Unary<T>
  sqrt: Unary<T>
}
