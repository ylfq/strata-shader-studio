import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const inverseSqrtNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.inverseSqrt',
  label: '平方根倒数',
  name: 'inverseSqrt',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'inverseSqrt(a)' }]),
})
