import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const radiansNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.radians',
  label: '转为弧度',
  name: 'radians',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 30)], output: 'scalar', wgsl: 'radians(a)' }]),
})
