import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, logicMathGroup, vectorizeSignatures } from '../helpers'

export const greaterEqualNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.greaterEqual',
  label: '大于等于',
  name: '>=',
  group: logicMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.25), floatArg('b', 0.5)], output: 'bool', wgsl: '(a >= b)' },
    ...intSigs(({ a, b }) => ({ inputs: [a, b], output: 'bool', wgsl: '(a >= b)' })),
  ]),
})
