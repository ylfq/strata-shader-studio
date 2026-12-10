import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const atanhNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.atanh',
  label: '反双曲正切',
  name: 'atanh',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'atanh(a)' }]),
})
