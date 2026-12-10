import type { NodeDefinition } from '../../../types'
import { defineMathNode, scalarMathGroup, threeFloats, vectorizeSignatures } from '../helpers'

export const smoothstepNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.smoothstep',
  label: '平滑阶跃',
  name: 'smoothstep',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: threeFloats(0, 1, 0.5, ['下边界', '上边界', '输入']), output: 'scalar', wgsl: 'smoothstep(a, b, c)' },
  ]),
})
