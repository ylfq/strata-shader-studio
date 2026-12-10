import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const sqrtNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.sqrt',
  label: '平方根',
  name: 'sqrt',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'sqrt(a)' }]),
})
