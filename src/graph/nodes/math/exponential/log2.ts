import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const log2Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.log2',
  label: '二进制对数',
  name: 'log2',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'log2(a)' }]),
})
