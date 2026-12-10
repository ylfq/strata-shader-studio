import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const unpack2x16unormNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.unpack2x16unorm',
  label: '解包归一化向量',
  name: 'unpack2x16unorm',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'uint', 0)], output: 'uv', wgsl: 'unpack2x16unorm(a)' }],
})
