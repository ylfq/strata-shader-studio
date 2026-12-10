import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const saturateNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.saturate',
  label: '饱和限制',
  name: 'saturate',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 1.25)], output: 'scalar', wgsl: 'saturate(a)' }]),
})
