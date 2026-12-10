import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const reflectNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.reflect',
  label: '反射方向',
  name: 'reflect',
  group: vectorMathGroup,
  signatures: widths.map(size => ({
    inputs: [arg('a', vectorTypes.scalar[size], unit(size)), arg('b', vectorTypes.scalar[size], unit(size, 1))],
    output: vectorTypes.scalar[size],
    wgsl: 'reflect(a, b)',
  })),
})
