import { arg, components } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup, shaderPart } from '../helpers'

export const unpack4xU8Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.unpack4xU8',
  label: '解包整数',
  name: 'unpack4xU8',
  group: packingMathGroup,
  signatures: [
    {
      inputs: [arg('a', 'uint', 0x04030201)],
      output: 'uvec4',
      wgsl: `vec4<u32>(${components.map((_, i) => shaderPart(i, 8, false)).join(', ')})`,
    },
  ],
})
