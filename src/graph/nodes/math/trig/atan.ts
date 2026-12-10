import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const atanNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.atan',
  label: '反正切',
  name: 'atan',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'atan(a)' }]),
})
