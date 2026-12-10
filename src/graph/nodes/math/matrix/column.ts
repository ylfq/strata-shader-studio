import { arg, matrixTypes, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, matrixIdentity, matrixMathGroup } from '../helpers'

export const matrixColumnNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.column',
  label: '提取矩阵列',
  name: 'Column',
  group: matrixMathGroup,
  signatures: widths.map(size => {
    const matrix = matrixTypes[size]
    return {
      inputs: [arg('a', matrix, matrixIdentity(size)), arg('b', 'int', 0, '列索引')],
      output: vectorTypes.scalar[size],
      wgsl: `a[clamp(b, 0, ${size - 1})]`,
    }
  }),
})
