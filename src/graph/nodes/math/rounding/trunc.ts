import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const truncNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.trunc',
  label: '向零取整',
  name: 'trunc',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 1.75)], output: 'scalar', wgsl: 'trunc(a)' }]),
})
