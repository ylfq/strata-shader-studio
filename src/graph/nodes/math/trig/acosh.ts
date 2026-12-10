import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const acoshNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.acosh',
  label: '反双曲余弦',
  name: 'acosh',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 1.5)], output: 'scalar', wgsl: 'acosh(a)' }]),
})
