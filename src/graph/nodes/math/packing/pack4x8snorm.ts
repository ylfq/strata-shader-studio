import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const pack4x8snormNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack4x8snorm',
  label: '打包归一化向量',
  name: 'pack4x8snorm',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'vec4', 0.5)], output: 'uint', wgsl: 'pack4x8snorm(a)' }],
})
