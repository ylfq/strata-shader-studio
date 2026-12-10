import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const expNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.exp',
  label: '自然指数',
  name: 'exp',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'exp(a)' }]),
})
