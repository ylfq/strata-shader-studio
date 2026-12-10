import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const unpack4x8snormNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.unpack4x8snorm',
  label: '解包归一化向量',
  name: 'unpack4x8snorm',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'uint', 0)], output: 'vec4', wgsl: 'unpack4x8snorm(a)' }],
})
