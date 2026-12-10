import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode } from '../helpers'

export const dot4I8PackedNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.dot4I8Packed',
  label: '四通道点积 · i8',
  name: 'dot4I8Packed',
  group: bitMathGroup,
  signatures: [
    {
      inputs: [arg('a', 'uint', 0x01020304), arg('b', 'uint', 0x02030405)],
      output: 'int',
      wgsl: `var result: i32 = 0;
     for (var shift = 0u; shift < 32u; shift += 8u) { result += (bitcast<i32>(((a >> shift) & 255u) << 24u) >> 24u) * (bitcast<i32>(((b >> shift) & 255u) << 24u) >> 24u); } return result;`,
      wgslBody: true,
    },
  ],
})
