import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const frexpExpNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.frexpExp',
  label: '浮点指数',
  name: 'frexp · exp',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 6)], output: 'int', wgsl: 'frexp(a).exp' }]),
})
