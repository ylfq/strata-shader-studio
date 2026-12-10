import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const crossNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.cross',
  label: '叉积',
  name: 'cross',
  group: vectorMathGroup,
  signatures: [
    { inputs: [arg('a', 'color', [1, 0, 0]), arg('b', 'color', [0, 1, 0])], output: 'color', wgsl: 'cross(a, b)' },
  ],
})
