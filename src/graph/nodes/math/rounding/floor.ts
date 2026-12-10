import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const floorNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.floor',
  label: '向下取整',
  name: 'floor',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'floor(a)' }]),
})
