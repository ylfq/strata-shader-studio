import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const ceilNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.ceil',
  label: '向上取整',
  name: 'ceil',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'ceil(a)' }]),
})
