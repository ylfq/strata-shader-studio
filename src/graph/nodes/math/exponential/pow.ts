import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const powNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pow',
  label: '幂',
  name: 'pow',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.5), floatArg('b', 2)], output: 'scalar', wgsl: 'pow(a, b)' },
  ]),
})
