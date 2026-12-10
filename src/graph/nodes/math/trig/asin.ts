import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const asinNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.asin',
  label: '反正弦',
  name: 'asin',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'asin(a)' }]),
})
