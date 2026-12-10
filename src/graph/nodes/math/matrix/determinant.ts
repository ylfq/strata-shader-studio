import { arg, matrixTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, matrixIdentity, matrixMathGroup } from '../helpers'

export const matrixDeterminantNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.determinant',
  label: '行列式',
  name: 'determinant',
  group: matrixMathGroup,
  signatures: widths.map(size => ({
    inputs: [arg('a', matrixTypes[size], matrixIdentity(size))],
    output: 'scalar' as const,
    wgsl: 'determinant(a)',
  })),
})
