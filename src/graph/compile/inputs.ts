import { isScalarType, laneCount, matrixSize, type MathType, type MatrixType, type VectorType } from '../../math/types'
import type { GNode, Params, PortType } from '../types'
import type { ShaderOps } from './operations'

export interface InputSource<T> {
  value: T
  type: PortType
}

export interface NodeInputs<T> {
  connected: (key: string) => boolean
  sourceType: (key: string) => PortType | undefined
  /** 读取连线值；未连接时返回 fallback。 */
  input: (key: string, fallback: T) => T
  /** 读取 RGB 颜色连线输入：标量连入时广播为灰度 vec3，未连接时返回 fallback。 */
  color: (key: string, fallback: T) => T
  /** 读取标量端口：已连线取上游值，未连线返回共享标量 uniform。 */
  scalar: (key: string) => T
  /** 读取 RGB 颜色端口：已连线取上游 vec3，未连线返回由 3 通道 uniform 打包的 vec3。 */
  swatch: (key: string) => T
  /** 读取强类型数学端口：已连线透传原生值（标量接入向量端口时自动广播）；未连线按类型打包共享 uniform。 */
  typed: (key: string, type: MathType, fallback: number[]) => T
}

/** 连线优先。未连接的本地参数转换为共享 GPU uniform；标量连入向量端口时自动广播。 */
export function createInputs<T>(
  node: GNode,
  defaults: Readonly<Params>,
  ops: ShaderOps<T>,
  sources: Map<string, InputSource<T>>,
): NodeInputs<T> {
  const { id } = node
  const connected = (key: string): boolean => sources.has(key)
  const sourceType = (key: string): PortType | undefined => sources.get(key)?.type
  const input = (key: string, fallback: T): T => sources.get(key)?.value ?? fallback
  const color = (key: string, fallback: T): T => {
    const source = sources.get(key)
    if (!source) return fallback
    return source.type === 'scalar' ? ops.vec('color', source.value) : source.value
  }
  const scalar = (key: string): T => {
    const source = sources.get(key)
    if (source) return source.value
    const value = Number(node.params[key] ?? defaults[key])
    return ops.param(id, key, value)
  }
  const swatch = (key: string): T => {
    const source = sources.get(key)
    if (source) return source.type === 'scalar' ? ops.vec('color', source.value) : source.value
    const hex = String(node.params[key] ?? defaults[key]).replace('#', '')
    const channels = parseInt(hex.length === 3 ? [...hex].map(c => c + c).join('') : hex, 16)
    const channel = (i: 0 | 1 | 2) => {
      const value = ((channels >> ((2 - i) * 8)) & 255) / 255
      return ops.param(id, key, value, i)
    }
    return ops.vec('color', channel(0), channel(1), channel(2))
  }
  const typed = (key: string, type: MathType, fallback: number[]): T => {
    const source = sources.get(key)
    if (source) {
      // 通用标量向向量广播（覆盖 vec2 / vec3 / vec4 等全部维度）。
      if (isScalarType(source.type) && !matrixSize(type) && laneCount(type) > 1) {
        return ops.vec(type as VectorType, source.value)
      }
      return source.value
    }
    const original = node.params[key]
    const local = Array.isArray(original) ? original : typeof original === 'number' ? [original] : fallback
    if (isScalarType(type)) {
      return ops.param(id, key, local[0] ?? fallback[0]!, undefined, type)
    }
    const channels = fallback.map((value, i) => ops.param(id, key, local[i] ?? value, i, type))
    if (matrixSize(type)) return ops.mat(type as MatrixType, ...channels)
    return ops.vec(type as VectorType, ...channels)
  }

  return { connected, sourceType, input, color, scalar, swatch, typed }
}
