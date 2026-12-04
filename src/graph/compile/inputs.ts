import type { MathType } from '../../math/types'
import { defaultsOf } from '../catalog'
import type { GNode } from '../types'
import { gray, type Lanes, type ScalarOps, type Step } from './operations'

export interface NodeInputs<T> {
  connected: (key: string) => boolean
  input: (key: string, fallback: Lanes<T>) => Lanes<T>
  operand: (key: string) => Lanes<T>
  swatch: (key: string) => Lanes<T>
  typedInput: (key: string, type: MathType, fallback: number[]) => T[]
  derive: (key: string, assign: (value: T, result: Lanes<T>) => void) => Lanes<T>
}

/** 连线优先。未连接的本地参数转换为共享 GPU uniform。 */
export function createInputs<T>(
  node: GNode,
  ops: ScalarOps<T>,
  sources: Map<string, Lanes<T>>,
  steps: Step[]
): NodeInputs<T> {
  const { id } = node
  const { n } = ops
  const connected = (key: string): boolean => sources.has(key)
  const input = (key: string, fallback: Lanes<T>): Lanes<T> => sources.get(key) ?? fallback
  const operand = (key: string): Lanes<T> => {
    const source = sources.get(key)
    if (source) return source
    const value = Number(node.params[key] ?? defaultsOf(node.kind)[key])
    return gray(ops.param(id, key, value))
  }

  // 派生表达式随采样步骤构造，直接引用共享 uniform 节点。
  const derive: NodeInputs<T>['derive'] = (key, assign) => {
    const source = operand(key),
      result = gray(n(0))
    const update = () => assign(source[0], result)
    if (connected(key)) steps.push(update)
    else update()
    return result
  }
  const swatch = (key: string): Lanes<T> => {
    const source = sources.get(key)
    if (source) return source
    const hex = String(node.params[key] ?? defaultsOf(node.kind)[key]).replace('#', '')
    const channels = parseInt(hex.length === 3 ? [...hex].map(c => c + c).join('') : hex, 16)
    const channel = (i: 0 | 1 | 2) => {
      const value = ((channels >> ((2 - i) * 8)) & 255) / 255
      return ops.param(id, key, value, i)
    }
    return [channel(0), channel(1), channel(2)]
  }
  const typedInput = (key: string, type: MathType, fallback: number[]): T[] => {
    const source = sources.get(key)
    if (source) return source
    const original = node.params[key]
    const local = Array.isArray(original) ? original : typeof original === 'number' ? [original] : fallback
    return fallback.map((value, i) =>
      ops.param(id, key, local[i] ?? value, fallback.length > 1 ? i : undefined, type)
    )
  }

  return { connected, input, operand, swatch, typedInput, derive }
}
