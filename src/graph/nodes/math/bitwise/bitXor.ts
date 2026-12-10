import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const bitXorNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.bitXor',
  label: '按位异或',
  name: '^',
  group: bitMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures(intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a ^ b)' }))),
})
