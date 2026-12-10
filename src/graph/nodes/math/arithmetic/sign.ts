import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const signNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.sign',
  label: '符号',
  name: 'sign',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', -0.5)], output: 'scalar', wgsl: 'sign(a)' },
    ...intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: 'sign(a)' }), ['int']),
  ]),
})
