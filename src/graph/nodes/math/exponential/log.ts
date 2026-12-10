import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const logNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.log',
  label: '自然对数',
  name: 'log',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'log(a)' }]),
})
