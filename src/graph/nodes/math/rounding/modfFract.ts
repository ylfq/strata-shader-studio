import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const modfFractNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.modfFract',
  label: '带符号小数',
  name: 'modf · fract',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', -2.75)], output: 'scalar', wgsl: 'modf(a).fract' }]),
})
