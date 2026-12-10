import { isScalarType, laneCount, laneType, matrixSize } from '../math/types'
import type { Edge, OutputPort, PortType } from './types'

/** 候选签名只包含连线约束所需的信息，求解器无需访问参数或节点目录。 */
export interface Signature {
  id: string
  inputs: { key: string; type: PortType }[]
  outputs: OutputPort[]
  broadcast?: boolean
}
type Choices = Map<string, readonly Signature[]>

/**
 * 端口兼容规则：
 * 1. 类型完全一致；
 * 2. 声明 `broadcast: true` 的节点允许同标量族标量连入向量输入端口（如 f32 -> vec2/3/4、灰度标量 -> RGB 颜色、bool -> bvec3）。
 */
export function compatiblePorts(
  emitted: PortType | null | undefined,
  expected: PortType | undefined,
  broadcast = false,
): boolean {
  if (!emitted || !expected) return false
  if (emitted === expected) return true
  if (broadcast && isScalarType(emitted) && !matrixSize(expected) && laneCount(expected) > 1) {
    return laneType(expected) === emitted
  }
  return false
}

const inputType = (s: Signature, e: Edge) => s.inputs.find(p => p.key === e.input)?.type
const outputType = (s: Signature, e: Edge) => s.outputs.find(p => p.key === e.output)?.type

// 每条连线同时约束两端。保留完整签名，才能表达比较、归约、广播和矩阵运算的异型输出。
export function inferSignatures(choices: Choices, edges: Edge[]): Map<string, Signature> | null {
  const incoming = new Map<string, Edge[]>()
  const outgoing = new Map<string, Edge[]>()
  for (const id of choices.keys()) {
    incoming.set(id, [])
    outgoing.set(id, [])
  }
  for (const edge of edges) {
    const inputs = incoming.get(edge.to)
    if (!inputs || !choices.has(edge.from) || inputs.some(e => e.input === edge.input)) return null
    inputs.push(edge)
  }

  // 按文档节点顺序遍历同级目标，保证调整连线顺序不会改变推断结果。
  for (const inputs of incoming.values()) for (const edge of inputs) outgoing.get(edge.from)!.push(edge)
  const remaining = new Map([...incoming].map(([id, inputs]) => [id, inputs.length]))
  const order = [...choices.keys()].filter(id => !remaining.get(id))
  for (const id of order) {
    for (const { to } of outgoing.get(id)!) {
      const count = remaining.get(to)! - 1
      remaining.set(to, count)
      if (!count) order.push(to)
    }
  }
  if (order.length !== choices.size) return null

  const first = (domains: Choices) => new Map([...domains].map(([id, options]) => [id, options[0]!]))
  const preferred = first(choices)
  const matches = (source: Signature, target: Signature, edge: Edge) =>
    compatiblePorts(outputType(source, edge), inputType(target, edge), target.broadcast)
  // 默认签名全部兼容时直接复用，保留标量接入颜色端口时的默认行为。
  if (edges.every(e => matches(preferred.get(e.from)!, preferred.get(e.to)!, e))) return preferred

  const neighbors = (id: string) => [...incoming.get(id)!, ...outgoing.get(id)!]
  function solve(domains: Choices, pending: Set<Edge>): Choices | null {
    // 删除后允许相邻约束再次将这条边加入队列，直到候选集合稳定。
    for (const edge of pending) {
      pending.delete(edge)
      const sources = domains.get(edge.from)!,
        targets = domains.get(edge.to)!
      const possibleSources = sources.filter(source => targets.some(target => matches(source, target, edge)))
      if (!possibleSources.length) return null
      const possibleTargets = targets.filter(target =>
        possibleSources.some(source => matches(source, target, edge)),
      )
      for (const [id, narrowed] of [
        [edge.from, possibleSources],
        [edge.to, possibleTargets],
      ] as const) {
        if (narrowed.length === domains.get(id)!.length) continue
        domains.set(id, narrowed)
        for (const other of neighbors(id)) if (other !== edge) pending.add(other)
      }
    }

    // 分支汇合时，每条边单独可行仍可能整体冲突。先尝试默认签名，失败再回溯。
    for (const id of order) {
      const candidates = domains.get(id)!
      if (candidates.length === 1) continue
      const inputs = incoming.get(id)!
      const cost = (s: Signature) =>
        s === preferred.get(id)
          ? -1
          : inputs.filter(e => outputType(domains.get(e.from)![0]!, e) !== inputType(s, e)).length
      const ranked = [...candidates].sort((a, b) => cost(a) - cost(b))
      // 按拓扑顺序处理时，上游已确定。只有输出类型不同才需要继续搜索。
      const outputs = outgoing.get(id)!
      if (outputs.every(e => ranked.every(s => outputType(s, e) === outputType(ranked[0]!, e)))) {
        domains.set(id, [ranked[0]!])
        continue
      }
      for (const candidate of ranked) {
        const branch = new Map(domains)
        branch.set(id, [candidate])
        const result = solve(branch, new Set(neighbors(id)))
        if (result) return result
      }
      return null
    }
    return domains
  }
  const resolved = solve(new Map(choices), new Set(edges))
  return resolved && first(resolved)
}
