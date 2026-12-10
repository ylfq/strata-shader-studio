import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const sinhNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.sinh',
  label: '双曲正弦',
  name: 'sinh',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'sinh(a)' }]),
})
