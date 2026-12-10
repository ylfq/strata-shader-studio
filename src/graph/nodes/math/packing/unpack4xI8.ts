import { arg, components } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup, shaderPart } from '../helpers'

export const unpack4xI8Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.unpack4xI8',
  label: '解包整数',
  name: 'unpack4xI8',
  group: packingMathGroup,
  signatures: [
    {
      inputs: [arg('a', 'uint', 0x04030201)],
      output: 'ivec4',
      wgsl: `vec4<i32>(${components.map((_, i) => shaderPart(i, 8, true)).join(', ')})`,
    },
  ],
})
