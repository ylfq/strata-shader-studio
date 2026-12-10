import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const bitNotNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.bitNot',
  label: '按位取反',
  name: '~',
  group: bitMathGroup,
  signatures: vectorizeSignatures(intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: '(~a)' }))),
})
