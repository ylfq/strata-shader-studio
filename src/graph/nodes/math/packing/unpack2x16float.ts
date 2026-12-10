import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const unpack2x16floatNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.unpack2x16float',
  label: '解包半精度浮点数',
  name: 'unpack2x16float',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'uint', 0x38003c00)], output: 'uv', wgsl: 'unpack2x16float(a)' }],
})
