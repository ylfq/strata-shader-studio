import {
  arg,
  argumentKeys,
  components,
  scalarTypes,
  shortVector,
  typeName,
  vectorTypes,
  widths,
} from '../../../math/types'
import type { NodeDefinition } from '../../types'
import { defineMathNode, type MathSignatureSpec } from '../math/helpers'

const combineSignatures: MathSignatureSpec[] = []

for (const size of widths) {
  const lanes = components.slice(0, size)
  for (const family of scalarTypes) {
    const type = vectorTypes[family][size]
    const wg = typeName(type)
    const tag = shortVector(family, size)
    const display = tag.replace(/^([iub]?)vec/, (_, prefix: string) => prefix.toUpperCase() + 'Vec')
    const params = argumentKeys.slice(0, size)
    const inputs = params.map((key, i) =>
      arg(key, family, Number(i === 0), lanes[i]!.toUpperCase(), `输出向量的 ${lanes[i]!.toUpperCase()} 分量`),
    )
    combineSignatures.push({
      id: type,
      en: 'Combine ' + display,
      inputs,
      output: type,
      wgsl: `${wg}(${params.join(', ')})`,
    })
  }
}

export const combineNode: NodeDefinition = defineMathNode({
  kind: 'combine',
  label: '向量组合',
  en: 'Combine Vector',
  name: 'Combine',
  group: '组合与拆分',
  icon: 'combine',
  overloadable: true,
  component: true,
  libraryName: 'Combine',
  libraryGroup: '组合与拆分',
  quickSearch: false,
  description: '按连线或所选目标类型自动适配，将标量分量（X / Y / Z / W）直接组合为向量。',
  search: [
    'vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3 uvec4 bvec2 bvec3 bvec4 float',
    '向量 组合 构造 合并 拼接 compose merge join construct',
  ],
  signatures: combineSignatures,
})
