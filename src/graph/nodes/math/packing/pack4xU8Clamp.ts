import { arg, components } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup, shaderPack } from '../helpers'

export const pack4xU8ClampNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack4xU8Clamp',
  label: '限幅打包整数',
  name: 'pack4xU8Clamp',
  group: packingMathGroup,
  signatures: [
    { inputs: [arg('a', 'uvec4', [1, 2, 3, 4])], output: 'uint', wgsl: shaderPack(components.map(lane => `min(a.${lane}, 255u)`), 8) },
  ],
})
