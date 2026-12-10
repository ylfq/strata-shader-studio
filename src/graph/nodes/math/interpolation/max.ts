import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, shortcutMathColor, shortcutMathGroup, vectorizeSignatures } from '../helpers'

export const maxNode: NodeDefinition = defineMathNode({
  kind: 'max',
  label: '最大值',
  en: 'Maximum',
  name: 'max',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'max',
  formula: 'max(A, B)',
  description: '取 A 和 B 中较大的值。',
  quickSearch: false,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.25), floatArg('b', 0.75)], output: 'scalar', wgsl: 'max(a, b)' },
    ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: 'max(a, b)' })),
  ]),
})
