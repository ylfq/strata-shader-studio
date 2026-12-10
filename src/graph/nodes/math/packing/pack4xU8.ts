import { arg, components } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup, shaderPack } from '../helpers'

export const pack4xU8Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack4xU8',
  label: '打包整数',
  name: 'pack4xU8',
  group: packingMathGroup,
  signatures: [
    { inputs: [arg('a', 'uvec4', [1, 2, 3, 4])], output: 'uint', wgsl: shaderPack(components.map(lane => `a.${lane}`), 8) },
  ],
})
