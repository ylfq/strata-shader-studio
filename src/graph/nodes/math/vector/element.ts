import { arg, scalarTypes, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const elementNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.element',
  label: '提取分量',
  name: 'Index',
  group: vectorMathGroup,
  signatures: widths.flatMap(size =>
    scalarTypes.map(family => ({
      inputs: [arg('a', vectorTypes[family][size], unit(size)), arg('b', 'int', 0, '分量索引')],
      output: family,
      wgsl: `a[clamp(b, 0, ${size - 1})]`,
    })),
  ),
})
