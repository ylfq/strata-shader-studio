import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, shortcutMathColor, shortcutMathGroup, vectorizeSignatures } from '../helpers'

export const fractNode: NodeDefinition = defineMathNode({
  kind: 'fract',
  label: '小数部分',
  en: 'Fraction',
  name: 'fract',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'fract',
  formula: 'fract(A)',
  description: '输出 A − floor(A)，结果在 0 到 1 之间，不含 1。',
  quickSearch: false,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.25)], output: 'scalar', wgsl: 'fract(a)' }]),
})
