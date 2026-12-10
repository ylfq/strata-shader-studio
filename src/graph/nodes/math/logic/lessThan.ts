import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, logicMathGroup, vectorizeSignatures } from '../helpers'

export const lessThanNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.lessThan',
  label: '小于',
  name: '<',
  group: logicMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.25), floatArg('b', 0.5)], output: 'bool', wgsl: '(a < b)' },
    ...intSigs(({ a, b }) => ({ inputs: [a, b], output: 'bool', wgsl: '(a < b)' })),
  ]),
})
