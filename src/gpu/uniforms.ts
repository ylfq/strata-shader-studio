import { uint, uniform } from 'three/tsl'
import type { Node, UniformNode } from 'three/webgpu'
import type { GNode, Graph, ParamValue } from '../graph'
import { laneType, type MathType } from '../math/types'

export type ScalarNode = Node<'float'> | Node<'int'> | Node<'uint'> | Node<'bool'>

interface UniformEntry {
  nodeId: string
  paramKey: string
  channel: number | undefined
  expr: ScalarNode
  current: number
  refs: number
  write: (value: number) => void
}

function extractChannel(raw: ParamValue | undefined, channel: number | undefined): number | undefined {
  if (typeof raw === 'number') return raw
  if (Array.isArray(raw)) {
    const lane = raw[channel ?? 0]
    return typeof lane === 'number' ? lane : undefined
  }
  if (typeof raw === 'string' && channel !== undefined) {
    const hex = raw.replace('#', '')
    const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex
    const byte = parseInt(full.slice(channel * 2, channel * 2 + 2), 16)
    return Number.isNaN(byte) ? undefined : byte / 255
  }
  return undefined
}

/**
 * 全局共享的 Uniform 存储。
 * 主预览、节点缩略图与读数计算着色器引用同一组 uniform 节点，修改参数只需一次同步。
 */
export class UniformStore {
  readonly seconds: UniformNode<'float', number> = uniform(0)
  private readonly entries = new Map<string, UniformEntry>()

  acquire(
    nodeId: string,
    paramKey: string,
    initial: number,
    channel?: number,
    valueType: MathType = 'scalar',
    tracker?: Set<string>,
  ): ScalarNode {
    const key = `${nodeId}|${paramKey}|${channel ?? '-'}|${valueType}`
    let entry = this.entries.get(key)
    if (!entry) {
      const primitive = laneType(valueType)
      if (primitive === 'bool') {
        const encoded = initial ? 1 : 0
        const node = uniform(encoded, 'uint')
        entry = {
          nodeId,
          paramKey,
          channel,
          expr: node.notEqual(uint(0)),
          current: encoded,
          refs: 0,
          write: v => {
            const next = v ? 1 : 0
            if (entry!.current !== next) {
              entry!.current = next
              node.value = next
            }
          },
        }
      } else {
        const node =
          primitive === 'int'
            ? uniform(initial, 'int')
            : primitive === 'uint'
              ? uniform(initial, 'uint')
              : uniform(initial)
        entry = {
          nodeId,
          paramKey,
          channel,
          expr: node,
          current: initial,
          refs: 0,
          write: v => {
            if (!Object.is(entry!.current, v)) {
              entry!.current = v
              node.value = v
            }
          },
        }
      }
      this.entries.set(key, entry)
    }
    if (tracker && !tracker.has(key)) {
      tracker.add(key)
      entry.refs++
    }
    return entry.expr
  }

  release(keys: Iterable<string>): void {
    for (const key of keys) {
      const entry = this.entries.get(key)
      if (!entry) continue
      entry.refs--
      if (entry.refs <= 0) this.entries.delete(key)
    }
  }

  /** 遍历当前存活的 uniform，将已变化的参数值同步写入并收集受影响的节点 ID。 */
  sync(graph: Graph, nodesById?: ReadonlyMap<string, GNode>): Set<string> {
    const map = nodesById ?? new Map(graph.nodes.map(n => [n.id, n]))
    const changedNodes = new Set<string>()
    for (const entry of this.entries.values()) {
      const node = map.get(entry.nodeId)
      if (!node) continue
      const next = extractChannel(node.params[entry.paramKey], entry.channel)
      if (next === undefined) continue
      const before = entry.current
      entry.write(next)
      if (!Object.is(before, entry.current)) changedNodes.add(entry.nodeId)
    }
    return changedNodes
  }

  clear(): void {
    this.entries.clear()
  }
}
