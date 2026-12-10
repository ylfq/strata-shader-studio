import { arg, matrixTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import {
  defineMathNode,
  floatArg,
  intSigs,
  matrixIdentity,
  shortcutMathColor,
  shortcutMathGroup,
  vectorizeSignatures,
} from '../helpers'

const matrixAddSigs = widths.map(size => {
  const matrix = matrixTypes[size]
  const id = matrixIdentity(size)
  return { inputs: [arg('a', matrix, id), arg('b', matrix, id)], output: matrix, wgsl: '(a + b)' }
})

export const addNode: NodeDefinition = defineMathNode({
  kind: 'add',
  label: '加法',
  en: 'Add',
  name: '+',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'add',
  formula: 'A + B',
  description: '将 A 与 B 相加，支持标量、向量、标量-向量混算与矩阵相加。',
  quickSearch: false,
  broadcast: true,
  nativeScalarInputs: 'binary',
  search: ['算术', '矩阵相加', 'add', '+'],
  signatures: [
    ...vectorizeSignatures([
      { inputs: [floatArg('a', 0.5), floatArg('b', 0.5)], output: 'scalar', wgsl: '(a + b)' },
      ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a + b)' })),
    ]),
    ...matrixAddSigs,
  ],
})
