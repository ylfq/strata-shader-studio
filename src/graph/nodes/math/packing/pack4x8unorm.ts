import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const pack4x8unormNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack4x8unorm',
  label: '打包归一化向量',
  name: 'pack4x8unorm',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'vec4', 0.5)], output: 'uint', wgsl: 'pack4x8unorm(a)' }],
})
