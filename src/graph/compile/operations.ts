import type { MathSpec, MathType } from '../../math/types'

export type Binary<T> = (a: T | number, b: T | number) => T
export type Unary<T> = (a: T | number) => T
/** 节点编译层仅面向着色器表达式后端，通过 param 绑定共享 uniform，通过 math 生成原生 WGSL 运算。 */
export interface ScalarOps<T> {
  n: (value: number) => T
  let: (value: T) => T
  param: (nodeId: string, key: string, value: number, channel?: number, valueType?: MathType) => T
  math: (operation: MathSpec, args: T[][]) => T[]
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

/** 前三个分量始终可用于 RGB 预览。四维向量和矩阵按需占用后续位置。 */
export type Lanes<T> = [T, T, T, ...T[]]
export type Sample<T> = (u: T, v: T, seconds?: T) => Lanes<T>
export type Step = () => void
export function gray<T>(value: T): Lanes<T> {
  return [value, value, value]
}
export function setGray<T>(out: Lanes<T>, value: T): void {
  out[0] = out[1] = out[2] = value
}
