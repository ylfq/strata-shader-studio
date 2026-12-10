import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const firstLeadingBitNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.firstLeadingBit',
  label: '最高有效位',
  name: 'firstLeadingBit',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'firstLeadingBit(a)' }))),
})
