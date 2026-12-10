import type { NodeDefinition } from '../../../types'
import { defineMathNode, scalarMathGroup, threeFloats, vectorizeSignatures } from '../helpers'

export const fmaNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.fma',
  label: '乘加',
  name: 'fma',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: threeFloats(0.5, 2, 0.25, ['乘数 A', '乘数 B', '加数']), output: 'scalar', wgsl: 'fma(a, b, c)' },
  ]),
})
