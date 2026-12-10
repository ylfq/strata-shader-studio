import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const firstTrailingBitNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.firstTrailingBit',
  label: '最低有效位',
  name: 'firstTrailingBit',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'firstTrailingBit(a)' }))),
})
