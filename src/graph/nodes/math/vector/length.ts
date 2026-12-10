import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, vectorMathGroup } from '../helpers'

export const lengthNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.length',
  label: '长度',
  name: 'length',
  group: vectorMathGroup,
  signatures: [
    { inputs: [floatArg('a', -0.5)], output: 'scalar', wgsl: 'length(a)' },
    ...widths.map(size => ({
      inputs: [arg('a', vectorTypes.scalar[size], unit(size))],
      output: 'scalar' as const,
      wgsl: 'length(a)',
    })),
  ],
})
