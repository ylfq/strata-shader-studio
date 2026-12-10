import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const tanNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.tan',
  label: '正切',
  name: 'tan',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'tan(a)' }]),
})
