import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, logicMathGroup, vectorizeSignatures } from '../helpers'

export const notEqualNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.notEqual',
  label: '不等于',
  name: '!=',
  group: logicMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.25), floatArg('b', 0.5)], output: 'bool', wgsl: '(a != b)' },
    ...intSigs(({ a, b }) => ({ inputs: [a, b], output: 'bool', wgsl: '(a != b)' })),
    { inputs: [arg('a', 'bool', 1), arg('b', 'bool', 0)], output: 'bool', wgsl: '(a != b)' },
  ]),
})
