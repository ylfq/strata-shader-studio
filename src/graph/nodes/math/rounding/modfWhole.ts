import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const modfWholeNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.modfWhole',
  label: '整数部分',
  name: 'modf · whole',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', -2.75)], output: 'scalar', wgsl: 'modf(a).whole' }]),
})
