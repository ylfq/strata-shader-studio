import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const countOneBitsNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.countOneBits',
  label: '置位数',
  name: 'countOneBits',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'countOneBits(a)' }))),
})
