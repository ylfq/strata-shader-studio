import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode } from '../helpers'

export const dot4U8PackedNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.dot4U8Packed',
  label: '四通道点积 · u8',
  name: 'dot4U8Packed',
  group: bitMathGroup,
  signatures: [
    {
      inputs: [arg('a', 'uint', 0x01020304), arg('b', 'uint', 0x02030405)],
      output: 'uint',
      wgsl: `var result: u32 = 0;
     for (var shift = 0u; shift < 32u; shift += 8u) { result += ((a >> shift) & 255u) * ((b >> shift) & 255u); } return result;`,
      wgslBody: true,
    },
  ],
})
