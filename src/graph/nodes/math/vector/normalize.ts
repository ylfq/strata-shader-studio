import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const normalizeNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.normalize',
  label: '归一化',
  name: 'normalize',
  group: vectorMathGroup,
  description: '将非零向量缩放为单位长度。零向量保留为零。',
  signatures: widths.map(size => ({
    inputs: [arg('a', vectorTypes.scalar[size], unit(size))],
    output: vectorTypes.scalar[size],
    wgsl: ({ outWgsl }) => ({ wgsl: `if (all(a == ${outWgsl}(0.0))) { return a; } return normalize(a);`, wgslBody: true }),
  })),
})
