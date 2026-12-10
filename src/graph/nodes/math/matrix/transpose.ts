import { arg, matrixTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, matrixIdentity, matrixMathGroup } from '../helpers'

export const matrixTransposeNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.transpose',
  label: '矩阵转置',
  name: 'transpose',
  group: matrixMathGroup,
  signatures: widths.map(size => {
    const matrix = matrixTypes[size]
    return {
      inputs: [arg('a', matrix, matrixIdentity(size))],
      output: matrix,
      wgsl: 'transpose(a)',
    }
  }),
})
