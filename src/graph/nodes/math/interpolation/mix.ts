import type { NodeDefinition } from '../../../types'
import { defineMathNode, scalarMathGroup, threeFloats, vectorizeSignatures } from '../helpers'

export const mixMathNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.mix',
  label: '线性插值',
  name: 'mix',
  group: scalarMathGroup,
  broadcast: true,
  nativeScalarInputs: [2],
  signatures: vectorizeSignatures([
    { inputs: threeFloats(0, 1, 0.5, ['起点', '终点', '权重']), output: 'scalar', wgsl: 'mix(a, b, c)' },
  ]),
})
