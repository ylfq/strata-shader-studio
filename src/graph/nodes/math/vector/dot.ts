import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

const dotFamilies = ['scalar', 'int', 'uint'] as const

export const dotNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.dot',
  label: '点积',
  name: 'dot',
  group: vectorMathGroup,
  signatures: widths.flatMap(size =>
    dotFamilies.map(family => {
      const type = vectorTypes[family][size]
      return { inputs: [arg('a', type, unit(size)), arg('b', type, unit(size))], output: family, wgsl: 'dot(a, b)' }
    }),
  ),
})
