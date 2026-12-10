import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const exp2Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.exp2',
  label: '二进制指数',
  name: 'exp2',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'exp2(a)' }]),
})
