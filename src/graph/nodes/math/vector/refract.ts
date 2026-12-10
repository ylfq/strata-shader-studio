import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const refractNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.refract',
  label: '折射方向',
  name: 'refract',
  group: vectorMathGroup,
  signatures: widths.map(size => ({
    inputs: [
      arg('a', vectorTypes.scalar[size], unit(size)),
      arg('b', vectorTypes.scalar[size], unit(size, 1)),
      arg('c', 'scalar', 0.75, '折射率比'),
    ],
    output: vectorTypes.scalar[size],
    wgsl: 'refract(a, b, c)',
  })),
})
