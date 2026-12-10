import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const unpack2x16snormNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.unpack2x16snorm',
  label: '解包归一化向量',
  name: 'unpack2x16snorm',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'uint', 0)], output: 'uv', wgsl: 'unpack2x16snorm(a)' }],
})
