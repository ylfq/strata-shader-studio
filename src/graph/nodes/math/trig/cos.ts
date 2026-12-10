import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, shortcutMathColor, shortcutMathGroup, vectorizeSignatures } from '../helpers'

export const cosNode: NodeDefinition = defineMathNode({
  kind: 'cos',
  label: '余弦',
  en: 'Cosine',
  name: 'cos',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'cos',
  formula: 'cos(A)',
  description: '计算输入的余弦。角度单位为弧度。',
  quickSearch: false,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 1)], output: 'scalar', wgsl: 'cos(a)' }]),
})
