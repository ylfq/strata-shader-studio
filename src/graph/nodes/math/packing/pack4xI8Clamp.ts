import { arg, components } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup, shaderPack } from '../helpers'

export const pack4xI8ClampNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack4xI8Clamp',
  label: '限幅打包整数',
  name: 'pack4xI8Clamp',
  group: packingMathGroup,
  signatures: [
    { inputs: [arg('a', 'ivec4', [1, 2, 3, 4])], output: 'uint', wgsl: shaderPack(components.map(lane => `bitcast<u32>(clamp(a.${lane}, -128, 127))`), 8) },
  ],
})
