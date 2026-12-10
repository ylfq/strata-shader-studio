import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const roundNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.round',
  label: '就近取偶',
  name: 'round',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 2.5)], output: 'scalar', wgsl: 'round(a)' }]),
})
