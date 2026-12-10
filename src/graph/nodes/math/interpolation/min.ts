import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, shortcutMathColor, shortcutMathGroup, vectorizeSignatures } from '../helpers'

export const minNode: NodeDefinition = defineMathNode({
  kind: 'min',
  label: '最小值',
  en: 'Minimum',
  name: 'min',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'min',
  formula: 'min(A, B)',
  description: '取 A 和 B 中较小的值。',
  quickSearch: false,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.25), floatArg('b', 0.75)], output: 'scalar', wgsl: 'min(a, b)' },
    ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: 'min(a, b)' })),
  ]),
})
