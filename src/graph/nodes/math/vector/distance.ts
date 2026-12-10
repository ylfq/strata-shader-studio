import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, vectorMathGroup } from '../helpers'

export const distanceNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.distance',
  label: '两点距离',
  name: 'distance',
  group: vectorMathGroup,
  signatures: [
    { inputs: [floatArg('a', 0.5), floatArg('b', 2)], output: 'scalar', wgsl: 'distance(a, b)' },
    ...widths.map(size => ({
      inputs: [arg('a', vectorTypes.scalar[size], unit(size)), arg('b', vectorTypes.scalar[size], unit(size, 1))],
      output: 'scalar' as const,
      wgsl: 'distance(a, b)',
    })),
  ],
})
