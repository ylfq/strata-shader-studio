import { isKind, definitionOf, outputTypeOf, type GNode, type PortType } from '../graph'
import { typeName } from '../math/types'

export { outputTypeOf } from '../graph'

// 图例、连线和端口提示共用颜色与类型名称。
interface PortStyle {
  color: string
  name: string
  shader: string
  short: string
}
const typed = (type: PortType, color: string, name: string, short: string = type): PortStyle => ({
  color,
  name,
  shader: typeName(type),
  short,
})
export const portTypes: Record<PortType, PortStyle> = {
  scalar: { color: '#62D9BA', name: '标量', shader: 'float', short: '值' },
  uv: { color: '#AE9AFF', name: '二维坐标', shader: 'vec2', short: 'UV' },
  color: { color: '#FFB766', name: 'RGB 颜色', shader: 'vec3', short: '颜色' },
  vec4: typed('vec4', '#D79CF0', '四维浮点向量'),
  int: typed('int', '#84B6FF', '有符号整数', 'i32'),
  uint: typed('uint', '#F3D76D', '无符号整数', 'u32'),
  bool: typed('bool', '#EF90A9', '布尔值', 'bool'),
  bvec2: typed('bvec2', '#F2A9B6', '二维布尔向量'),
  bvec3: typed('bvec3', '#DC81AE', '三维布尔向量'),
  bvec4: typed('bvec4', '#E6699B', '四维布尔向量'),
  ivec2: typed('ivec2', '#9DD2F5', '二维整数向量'),
  ivec3: typed('ivec3', '#7CA5F6', '三维整数向量'),
  ivec4: typed('ivec4', '#AFBBFF', '四维整数向量'),
  uvec2: typed('uvec2', '#E3C084', '二维无符号整数向量'),
  uvec3: typed('uvec3', '#DAE28A', '三维无符号整数向量'),
  uvec4: typed('uvec4', '#E3C651', '四维无符号整数向量'),
  mat2: typed('mat2', '#A2D8B1', '2 × 2 矩阵'),
  mat3: typed('mat3', '#B3D989', '3 × 3 矩阵'),
  mat4: typed('mat4', '#81CA96', '4 × 4 矩阵'),
  mat2x3: typed('mat2x3', '#A9D2BF', '2 列 3 行矩阵'),
  mat2x4: typed('mat2x4', '#88C6AA', '2 列 4 行矩阵'),
  mat3x2: typed('mat3x2', '#ACD299', '3 列 2 行矩阵'),
  mat3x4: typed('mat3x4', '#99C87C', '3 列 4 行矩阵'),
  mat4x2: typed('mat4x2', '#85C4AE', '4 列 2 行矩阵'),
  mat4x3: typed('mat4x3', '#73BF92', '4 列 3 行矩阵'),
}

export function portTypeOf(node: GNode | undefined, inputKey?: string): PortType | null {
  if (!node || !isKind(node.kind)) return null
  const definition = definitionOf(node.kind)
  if (inputKey === undefined) return outputTypeOf(node)
  return definition.inputs.find(port => port.key === inputKey)?.type ?? null
}

export function wireColors(from: PortType, to: PortType): { start: string; end: string; mixed: boolean } {
  return { start: portTypes[from].color, end: portTypes[to].color, mixed: from !== to }
}
