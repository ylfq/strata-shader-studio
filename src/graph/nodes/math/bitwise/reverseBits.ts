import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const reverseBitsNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.reverseBits',
  label: '位序反转',
  name: 'reverseBits',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'reverseBits(a)' }))),
})
