import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const stepNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.step',
  label: '阶跃',
  name: 'step',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.5, '边界'), floatArg('b', 0.75, '输入')], output: 'scalar', wgsl: 'step(a, b)' },
  ]),
})
