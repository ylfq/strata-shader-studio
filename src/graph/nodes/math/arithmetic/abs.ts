import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, shortcutMathColor, shortcutMathGroup, vectorizeSignatures } from '../helpers'

export const absNode: NodeDefinition = defineMathNode({
  kind: 'abs',
  label: '绝对值',
  en: 'Absolute',
  name: 'abs',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'abs',
  formula: '|A|',
  description: '取输入的绝对值。',
  quickSearch: false,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', -1)], output: 'scalar', wgsl: 'abs(a)' },
    ...intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'abs(a)' })),
  ]),
})
