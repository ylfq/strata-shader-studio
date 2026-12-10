import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, intSigs, scalarMathGroup, threeFloats, vectorizeSignatures } from '../helpers'

export const clampNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.clamp',
  label: '范围限制',
  name: 'clamp',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: threeFloats(0.5, 0, 1, ['输入', '下限', '上限']), output: 'scalar', wgsl: 'clamp(a, b, c)' },
    ...intSigs(({ a }, type) => ({
      inputs: [a, arg('b', type, 0), arg('c', type, 8)],
      output: type,
      wgsl: 'clamp(a, b, c)',
    })),
  ]),
})
