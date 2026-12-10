import { arg, argumentKeys, matrixTypes, typeName, unit, vectorTypes, widths } from '../../../math/types'
import type { NodeDefinition } from '../../types'
import { defineMathNode, type MathSignatureSpec } from '../math/helpers'

const combineMatrixSignatures: MathSignatureSpec[] = widths.map(size => {
  const matrix = matrixTypes[size]
  const wg = typeName(matrix)
  const column = vectorTypes.scalar[size]
  const columns = argumentKeys.slice(0, size)
  return {
    id: matrix,
    en: `Combine Mat${size}`,
    inputs: columns.map((key, i) => arg(key, column, unit(size, i), `列 ${i + 1}`, `输出方阵的第 ${i + 1} 列向量`)),
    output: matrix,
    wgsl: `${wg}(${columns.join(', ')})`,
  }
})

export const combineMatrixNode: NodeDefinition = defineMathNode({
  kind: 'combineMatrix',
  label: '矩阵组合',
  en: 'Combine Matrix',
  name: 'CombineMat',
  group: '组合与拆分',
  color: '#8bc8a5',
  icon: 'combine',
  overloadable: true,
  component: true,
  libraryName: 'CombineMat',
  libraryGroup: '组合与拆分',
  quickSearch: false,
  description: '按接入列向量维度或下游矩阵类型自动适配，将列向量组合为方阵（vec2 → mat2，vec3 → mat3，vec4 → mat4）。',
  search: [
    'mat2 mat3 mat4 vec2 vec3 vec4 矩阵运算 构造与转换',
    '矩阵 组合 构造 合并 拼接 按列构造矩阵 combine matrix compose mat',
  ],
  signatures: combineMatrixSignatures,
})
