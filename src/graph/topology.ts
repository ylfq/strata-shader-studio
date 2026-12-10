import { definitionOf, inputsOf, isKind, nodeSignature, outputTypeOf } from './catalog'
import { compatiblePorts } from './constraints'
import { resolveGraph } from './inference'
import type { Edge, GNode, Graph } from './types'

export interface GraphIndex {
  nodes: Map<string, GNode>
  incoming: Map<string, Map<string, Edge>>
  outgoing: Map<string, Set<string>>
}

/** 为已推断具体签名的图建立快速前向与反向连线索引。 */
export function indexResolvedGraph(graph: Graph): GraphIndex {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]))
  const incoming = new Map<string, Map<string, Edge>>()
  const outgoing = new Map<string, Set<string>>()
  for (const edge of graph.edges) {
    const target = nodes.get(edge.to)
    if (!target || !isKind(target.kind)) continue
    const expected = inputsOf(target).find(port => port.key === edge.input)?.type
    const broadcast = Boolean(definitionOf(target.kind).broadcast)
    if (!compatiblePorts(outputTypeOf(nodes.get(edge.from), edge.output), expected, broadcast)) continue
    let inputs = incoming.get(edge.to)
    if (!inputs) {
      inputs = new Map()
      incoming.set(edge.to, inputs)
    }
    inputs.set(edge.input, edge)
    let targets = outgoing.get(edge.from)
    if (!targets) {
      targets = new Set()
      outgoing.set(edge.from, targets)
    }
    targets.add(edge.to)
  }
  return { nodes, incoming, outgoing }
}

/** 编译与播放共用同一份有效连线规则。遇到不完整的临时图时跳过失效端口。 */
export function indexGraph(graph: Graph): GraphIndex {
  return indexResolvedGraph(resolveGraph(graph) ?? graph)
}

/** 收集目标节点的所有上游祖先（不含目标自身）。 */
export function ancestors(index: GraphIndex, targetId: string): string[] {
  const visited = new Set<string>()
  const pending: string[] = []
  for (const edge of index.incoming.get(targetId)?.values() ?? []) pending.push(edge.from)
  while (pending.length) {
    const id = pending.pop()!
    if (id === targetId || visited.has(id) || !index.nodes.has(id)) continue
    visited.add(id)
    for (const edge of index.incoming.get(id)?.values() ?? []) pending.push(edge.from)
  }
  return [...visited].sort()
}

/**
 * 计算目标节点及其祖先子图的结构缓存键。
 * 包含每个节点解析后的 signature，参数值通过共享 uniform 更新不进入缓存键。
 */
export function subgraphKey(index: GraphIndex, targetId: string): string {
  if (!index.nodes.has(targetId)) return JSON.stringify([targetId])
  const anc = ancestors(index, targetId)
  const scope = new Set<string>([targetId, ...anc])
  const nodeEntries = [...scope].sort().map(id => {
    const node = index.nodes.get(id)!
    const sigId = nodeSignature(node).id
    const connectedInputs = [...(index.incoming.get(id)?.keys() ?? [])].sort()
    return [id, node.kind, sigId, connectedInputs] as const
  })
  const edgesWithin: [string, string | undefined, string, string][] = []
  for (const id of [...scope].sort()) {
    const inputs = index.incoming.get(id)
    if (!inputs) continue
    for (const key of [...inputs.keys()].sort()) {
      const e = inputs.get(key)!
      if (scope.has(e.from)) edgesWithin.push([e.from, e.output, e.to, e.input])
    }
  }
  return JSON.stringify([targetId, nodeEntries, edgesWithin])
}

/** 收集给定节点集合影响到的所有节点（包含自身与全部传递下游）。 */
export function affectedDescendants(index: GraphIndex, roots: Iterable<string>): Set<string> {
  const visited = new Set<string>()
  const pending = [...roots]
  while (pending.length) {
    const id = pending.pop()!
    if (visited.has(id) || !index.nodes.has(id)) continue
    visited.add(id)
    for (const next of index.outgoing.get(id) ?? []) pending.push(next)
  }
  return visited
}

/** 基于已有索引检查目标节点是否受时间节点驱动。 */
export function usesTimeFromIndex(index: GraphIndex, targetId: string): boolean {
  const pending = [targetId]
  const visited = new Set<string>()
  while (pending.length) {
    const id = pending.pop()!
    if (visited.has(id)) continue
    visited.add(id)
    const node = index.nodes.get(id)
    if (node && definitionOf(node.kind).animated) return true
    for (const edge of index.incoming.get(id)?.values() ?? []) pending.push(edge.from)
  }
  return false
}

/** 只跟踪目标可达的时间输入，避免无关的时钟触发静态预览重绘。 */
export function usesTime(graph: Graph, targetId: string): boolean {
  return usesTimeFromIndex(indexGraph(graph), targetId)
}
