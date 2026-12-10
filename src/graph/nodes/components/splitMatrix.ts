import { matrixTypes, vectorTypes, widths } from '../../../math/types'
import { splitOutput } from '../../compile/operations'
import { defineNode, tupleParam, type SignatureSpec } from '../../define'
import type { NodeDefinition } from '../../types'
import { matrixIdentity } from '../math/helpers'

const splitMatrixSignatures: SignatureSpec[] = widths.map(size => {
  const matrix = matrixTypes[size]
  const columnType = vectorTypes.scalar[size]
  const identity = matrixIdentity(size)

  return {
    id: matrix,
    en: `Split Mat${size}`,
    inputs: [{ key: 'a', label: '矩阵', type: matrix }],
    outputs: Array.from({ length: size }, (_, i) => ({
      key: `c${i}`,
      label: `列 ${i + 1}`,
      type: columnType,
    })),
    params: [tupleParam('a', '矩阵', matrix, identity, '待按列向量拆分的源方阵')],
    previewType: matrix,
    compile({ ops, inputs }) {
      const mat = ops.let(inputs.typed('a', matrix, identity))
      const lanes = Object.fromEntries(Array.from({ length: size }, (_, i) => [`c${i}`, ops.col(mat, i)]))
      return splitOutput(mat, lanes)
    },
  }
})

export const splitMatrixNode: NodeDefinition = defineNode({
  kind: 'splitMatrix',
  label: '矩阵拆分',
  en: 'Split Matrix',
  group: '组合与拆分',
  color: '#8bc8a5',
  icon: 'split',
  description: '按接入方阵阶数自动适配，将矩阵按列拆分为对应维度的向量（mat2 → vec2，mat3 → vec3，mat4 → vec4）。',
  signatures: splitMatrixSignatures,
  overloadable: true,
  library: {
    name: 'SplitMat',
    group: '组合与拆分',
    component: true,
    quickSearch: false,
    search: [
      'mat2 mat3 mat4 vec2 vec3 vec4',
      '矩阵 拆分 列向量 分离 拆开 拆解 分解 split matrix column decompose',
    ],
  },
  compile({ ops }) {
    return ops.zero('mat2')
  },
})
