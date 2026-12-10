import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, shortcutMathColor, shortcutMathGroup, vectorizeSignatures } from '../helpers'

export const sinNode: NodeDefinition = defineMathNode({
  kind: 'sin',
  label: '正弦',
  en: 'Sine',
  name: 'sin',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'sin',
  formula: 'sin(A)',
  description: '计算输入的正弦。角度单位为弧度。',
  quickSearch: false,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 1)], output: 'scalar', wgsl: 'sin(a)' }]),
})
