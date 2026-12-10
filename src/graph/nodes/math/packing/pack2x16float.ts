import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const pack2x16floatNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack2x16float',
  label: '打包半精度浮点数',
  name: 'pack2x16float',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'uv', [1, 0.5])], output: 'uint', wgsl: 'pack2x16float(a)' }],
})
