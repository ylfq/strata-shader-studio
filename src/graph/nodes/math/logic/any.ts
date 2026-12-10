import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, logicMathGroup } from '../helpers'

export const anyNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.any',
  label: '任意分量为真',
  name: 'any',
  group: logicMathGroup,
  signatures: [
    { inputs: [arg('a', 'bool', 1)], output: 'bool', wgsl: 'any(a)' },
    ...widths.map(size => ({
      inputs: [arg('a', vectorTypes.bool[size], unit(size))],
      output: 'bool' as const,
      wgsl: 'any(a)',
    })),
  ],
})
