import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, logicMathGroup } from '../helpers'

export const allNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.all',
  label: '全部分量为真',
  name: 'all',
  group: logicMathGroup,
  signatures: [
    { inputs: [arg('a', 'bool', 1)], output: 'bool', wgsl: 'all(a)' },
    ...widths.map(size => ({
      inputs: [arg('a', vectorTypes.bool[size], unit(size))],
      output: 'bool' as const,
      wgsl: 'all(a)',
    })),
  ],
})
