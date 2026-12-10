import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const frexpFractNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.frexpFract',
  label: '浮点尾数',
  name: 'frexp · fract',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 6)], output: 'scalar', wgsl: 'frexp(a).fract' }]),
})
