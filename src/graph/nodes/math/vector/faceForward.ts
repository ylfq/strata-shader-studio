import { arg, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const faceForwardNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.faceForward',
  label: '调整法线朝向',
  name: 'faceForward',
  group: vectorMathGroup,
  signatures: widths.map(size => ({
    inputs: [
      arg('a', vectorTypes.scalar[size], unit(size)),
      arg('b', vectorTypes.scalar[size], unit(size, 1)),
      arg('c', vectorTypes.scalar[size], unit(size), '参考法线'),
    ],
    output: vectorTypes.scalar[size],
    wgsl: 'faceForward(a, b, c)',
  })),
})
