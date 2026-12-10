import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const quantizeToF16Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.quantizeToF16',
  label: '半精度量化',
  name: 'quantizeToF16',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.3333)], output: 'scalar', wgsl: 'quantizeToF16(a)' }]),
})
