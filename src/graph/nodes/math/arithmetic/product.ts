import { arg, matrixTypes, unit, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import {
  defineMathNode,
  floatArg,
  intSigs,
  matrixIdentity,
  shortcutMathColor,
  shortcutMathGroup,
  vectorizeSignatures,
  type MathSignatureSpec,
} from '../helpers'

const matrixMulSigs: MathSignatureSpec[] = widths.flatMap(size => {
  const matrix = matrixTypes[size]
  const vec = vectorTypes.scalar[size]
  const id = matrixIdentity(size)
  return [
    { inputs: [arg('a', matrix, id), arg('b', 'scalar', 1)], output: matrix, wgsl: '(a * b)' },
    { inputs: [arg('a', 'scalar', 1), arg('b', matrix, id)], output: matrix, wgsl: '(a * b)' },
    { inputs: [arg('a', matrix, id), arg('b', vec, unit(size))], output: vec, wgsl: '(a * b)' },
    { inputs: [arg('a', vec, unit(size)), arg('b', matrix, id)], output: vec, wgsl: '(a * b)' },
    { inputs: [arg('a', matrix, id), arg('b', matrix, id)], output: matrix, wgsl: '(a * b)' },
  ]
})

export const productNode: NodeDefinition = defineMathNode({
  kind: 'product',
  label: '乘法',
  en: 'Multiply',
  name: '*',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'product',
  formula: 'A × B',
  description: '将 A 与 B 相乘，支持标量、向量、标量-向量混算以及矩阵与向量/标量/矩阵乘法。',
  quickSearch: false,
  broadcast: true,
  nativeScalarInputs: 'binary',
  search: ['算术', '矩阵运算', '矩阵缩放', '标量乘矩阵', '矩阵乘向量', '向量乘矩阵', '矩阵乘积', 'product', 'multiply', '×', '*'],
  signatures: [
    ...vectorizeSignatures([
      { inputs: [floatArg('a', 1), floatArg('b', 1)], output: 'scalar', wgsl: '(a * b)' },
      ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a * b)' })),
    ]),
    ...matrixMulSigs,
  ],
})
