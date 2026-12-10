import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const coshNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.cosh',
  label: '双曲余弦',
  name: 'cosh',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'cosh(a)' }]),
})
