import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const countTrailingZerosNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.countTrailingZeros',
  label: '尾随零计数',
  name: 'countTrailingZeros',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'countTrailingZeros(a)' }))),
})
