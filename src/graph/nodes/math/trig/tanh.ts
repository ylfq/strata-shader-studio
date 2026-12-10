import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const tanhNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.tanh',
  label: '双曲正切',
  name: 'tanh',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'tanh(a)' }]),
})
