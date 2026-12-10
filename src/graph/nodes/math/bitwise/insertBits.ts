import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const insertBitsNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.insertBits',
  label: '替换位段',
  name: 'insertBits',
  group: bitMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures(
    intSigs(({ a, b }, type) => ({
      inputs: [a, b, arg('c', 'uint', 2, '偏移'), arg('d', 'uint', 4, '位数')],
      output: type,
      wgsl: 'insertBits(a, b, min(c, 32u), min(d, 32u - min(c, 32u)))',
    })),
    [2, 3],
  ),
})
