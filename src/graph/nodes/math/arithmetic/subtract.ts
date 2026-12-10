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

const matrixSubSigs = widths.map(size => {
  const matrix = matrixTypes[size]
  const id = matrixIdentity(size)
  return { inputs: [arg('a', matrix, id), arg('b', matrix, id)], output: matrix, wgsl: '(a - b)' }
})

export const subtractNode: NodeDefinition = defineMathNode({
  kind: 'subtract',
  label: '减法',
  en: 'Subtract',
  name: '-',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'subtract',
  formula: 'A − B',
  description: '计算 A 减去 B，支持标量、向量、标量-向量混算与矩阵相减。',
  quickSearch: false,
  broadcast: true,
  nativeScalarInputs: 'binary',
  search: ['算术', '矩阵相减', 'subtract', '−', '-'],
  signatures: [
    ...vectorizeSignatures([
      { inputs: [floatArg('a', 1), floatArg('b', 0.5)], output: 'scalar', wgsl: '(a - b)' },
      ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a - b)' })),
    ]),
    ...matrixSubSigs,
  ],
})
