import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const atan2Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.atan2',
  label: '双参数反正切',
  name: 'atan2',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.5), floatArg('b', 2)], output: 'scalar', wgsl: 'atan2(a, b)' },
  ]),
})
