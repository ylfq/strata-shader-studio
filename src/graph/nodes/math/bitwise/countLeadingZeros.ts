import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const countLeadingZerosNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.countLeadingZeros',
  label: '前导零计数',
  name: 'countLeadingZeros',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'countLeadingZeros(a)' }))),
})
