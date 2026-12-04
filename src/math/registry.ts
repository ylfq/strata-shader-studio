import { floatMath } from './float'
import { bitMath } from './bits'
import { vectorMath } from './vector'
import type { MathSpec } from './types'

/** 注册顺序决定多个签名均可用时的候选顺序，也用于运算库列表。 */
export const mathSpecs: MathSpec[] = [...floatMath, ...bitMath, ...vectorMath]
export type MathKind = `wgsl.${string}`

/** 旧版快捷节点使用独立的文档标识，按运算符与对应的 WGSL 重载归为一组。 */
export const shortcutNames: Partial<Record<string, string>> = {
  add: '+',
  subtract: '-',
  product: '*',
  divide: '/',
  sin: 'sin',
  cos: 'cos',
  abs: 'abs',
  fract: 'fract',
  min: 'min',
  max: 'max',
}

export const operationAliases: Partial<Record<string, string>> = {
  '−': '-',
  '×': '*',
  '÷': '/',
  negate: '-',
  lengthScalar: 'length',
}

/** 允许调用方直接传入任意节点标识。内置纹理节点和未知标识均查不到数学签名。 */
export const mathByKind: Partial<Record<string, MathSpec>> = Object.create(null)
for (const spec of mathSpecs) {
  const key: MathKind = `wgsl.${spec.id}`
  if (mathByKind[key]) throw new Error('Duplicate math node: ' + key)
  mathByKind[key] = spec
}
