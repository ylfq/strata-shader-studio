import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const extractBitsNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.extractBits',
  label: '提取位段',
  name: 'extractBits',
  group: bitMathGroup,
  signatures: vectorizeSignatures(
    intSigs(({ a }, type) => ({
      inputs: [a, arg('b', 'uint', 2, '偏移'), arg('c', 'uint', 4, '位数')],
      output: type,
      wgsl: ({ outWgsl }) =>
        `select(extractBits(a, min(b, 31u), min(c, 32u - min(b, 32u))), ${outWgsl}(0), b >= 32u || c == 0u)`,
    })),
    [1, 2],
  ),
})
