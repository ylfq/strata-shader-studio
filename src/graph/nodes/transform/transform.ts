import { arg, op } from '../../../math/types'
import { defineNode, tupleParam } from '../../define'
import type { NodeDefinition } from '../../types'
import { matrixIdentity } from '../math/helpers'

const id3 = matrixIdentity(3)
const id4 = matrixIdentity(4)

const transform2DSpec = op(
  'transform:uv',
  '坐标变换',
  'Transform',
  '变换',
  [arg('coord', 'uv', [0, 0], '坐标'), arg('matrix', 'mat3', id3, '变换矩阵')],
  'uv',
  '(matrix * vec3<f32>(coord, 1.0)).xy',
)

const transform3DSpec = op(
  'transform:color',
  '坐标变换',
  'Transform',
  '变换',
  [arg('coord', 'color', [0, 0, 0], '坐标'), arg('matrix', 'mat4', id4, '变换矩阵')],
  'color',
  '(matrix * vec4<f32>(coord, 1.0)).xyz',
)

export const transformNode: NodeDefinition = defineNode({
  kind: 'transform',
  label: '坐标变换',
  en: 'Transform',
  group: '变换',
  color: '#7ec4a8',
  icon: 'transform',
  description: '使用齐次变换矩阵对二维（mat3）或三维（mat4）坐标施加位移、旋转与缩放。',
  spatial: connected => !connected.has('coord'),
  overloadable: true,
  signatureSelectable: true,
  library: {
    name: 'Transform',
    group: '矩阵运算',
    search: ['坐标变换', '仿射变换', '变换', 'transform', 'apply', 'uv', 'mat3', 'mat4', '2d', '3d'],
  },
  signatures: [
    {
      id: 'uv',
      en: 'Transform 2D',
      inputs: [{ key: 'coord', label: '坐标', type: 'uv' }],
      output: 'uv',
      params: [tupleParam('matrix', '变换矩阵', 'mat3', id3, '应用于二维坐标的齐次变换矩阵')],
      compile({ uv, ops, inputs }) {
        return ops.math(transform2DSpec, [inputs.input('coord', uv), inputs.typed('matrix', 'mat3', id3)])
      },
    },
    {
      id: 'color',
      en: 'Transform 3D',
      inputs: [{ key: 'coord', label: '坐标', type: 'color' }],
      output: 'color',
      params: [tupleParam('matrix', '变换矩阵', 'mat4', id4, '应用于三维坐标的齐次变换矩阵')],
      compile({ uv, ops, inputs }) {
        const fallback = ops.vec('color', ops.comp(uv, 'x'), ops.comp(uv, 'y'), ops.n(0))
        return ops.math(transform3DSpec, [inputs.input('coord', fallback), inputs.typed('matrix', 'mat4', id4)])
      },
    },
  ],
  compile({ uv }) {
    return uv
  },
})
