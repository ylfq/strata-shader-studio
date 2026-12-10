import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, packingMathGroup } from '../helpers'

export const pack2x16snormNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.pack2x16snorm',
  label: '打包归一化向量',
  name: 'pack2x16snorm',
  group: packingMathGroup,
  signatures: [{ inputs: [arg('a', 'uv', 0.5)], output: 'uint', wgsl: 'pack2x16snorm(a)' }],
})
