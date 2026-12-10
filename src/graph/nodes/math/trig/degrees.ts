import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const degreesNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.degrees',
  label: '转为角度',
  name: 'degrees',
  group: scalarMathGroup,
  signatures: vectorizeSignatures([{ inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: 'degrees(a)' }]),
})
