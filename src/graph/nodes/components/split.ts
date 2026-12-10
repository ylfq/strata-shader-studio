import { components, laneCount, laneType, scalarTypes, shortVector, vectorTypes, widths } from '../../../math/types'
import { splitOutput } from '../../compile/operations'
import { defineNode, tupleParam, type SignatureSpec } from '../../define'
import type { NodeDefinition } from '../../types'

const splitSignatures: SignatureSpec[] = []

for (const family of scalarTypes) {
  for (const size of widths) {
    const type = vectorTypes[family][size]
    const tag = shortVector(family, size)
    const width = laneCount(type)
    const elementType = laneType(type)
    const display = tag.replace(/^([iub]?)vec/, (_, prefix: string) => prefix.toUpperCase() + 'Vec')

    splitSignatures.push({
      id: type,
      en: 'Split ' + display,
      inputs: [{ key: 'a', label: '向量', type }],
      outputs: components.slice(0, width).map(key => ({ key, label: key.toUpperCase(), type: elementType })),
      params: [tupleParam('a', '向量', type, Array<number>(width).fill(0), '待按分量拆分的源向量')],
      previewType: type,
      compile({ ops, inputs }) {
        const vector = ops.let(inputs.typed('a', type, Array<number>(width).fill(0)))
        const lanes = Object.fromEntries(components.slice(0, width).map(key => [key, ops.comp(vector, key)]))
        return splitOutput(vector, lanes)
      },
    })
  }
}

export const splitNode: NodeDefinition = defineNode({
  kind: 'split',
  label: '向量拆分',
  en: 'Split Vector',
  group: '组合与拆分',
  color: '#aa9fd1',
  icon: 'split',
  description: '按接入向量类型自动适配，直接拆分为对应数量的标量分量（X / Y / Z / W）。',
  signatures: splitSignatures,
  overloadable: true,
  library: {
    name: 'Split',
    group: '组合与拆分',
    component: true,
    quickSearch: false,
    search: [
      'vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3 uvec4 bvec2 bvec3 bvec4 float',
      '向量 拆分 分离 拆开 拆解 分解 通道 separate decompose break',
    ],
  },
  compile({ ops }) {
    return ops.zero('uv')
  },
})
