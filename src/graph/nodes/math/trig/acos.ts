import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const acosNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.acos',
  label: '反余弦',
  name: 'acos',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'acos(a)' }]),
})
