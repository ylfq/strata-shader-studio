import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const asinhNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.asinh',
  label: '反双曲正弦',
  name: 'asinh',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'asinh(a)' }]),
})
