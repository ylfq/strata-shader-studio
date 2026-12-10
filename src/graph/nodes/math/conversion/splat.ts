import { arg, scalarTypes, typeName, vectorTypes, widths } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, vectorMathGroup } from '../helpers'

export const splatNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.splat',
  label: '广播标量',
  name: 'splat',
  group: vectorMathGroup,
  libraryName: 'splat',
  libraryGroup: '构造与转换',
  overloadable: false,
  search: ['构造与转换', '广播', 'vec2', 'vec3', 'vec4', 'ivec2', 'uvec2', 'bvec2'],
  signatures: widths.flatMap(size =>
    scalarTypes.map(family => {
      const type = vectorTypes[family][size]
      const wg = typeName(type)
      return { id: type, en: wg, inputs: [arg('a', family, 1)], output: type, wgsl: `${wg}(a)` }
    }),
  ),
})
