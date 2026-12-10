/**
 * 节点图邻接索引与拓扑依赖分析工具。
 * 提供祖先/下游可达性遍历、着色器子图结构缓存键计算以及时间依赖检测。
 */

import { resolveGraph } from './GraphInference'
import type { Edge, GNode, Graph } from './GraphTypes'
import { definitionOf, isKind, nodeSignature, outputTypeOf, portAcceptsType } from './NodeCatalog'

/** 节点图双向邻接索引结构，供编译器与 GPU 脏区扩散调度器共享。 */
export interface GraphIndex {
  nodes: Map<string, GNode>
  incoming: Map<string, Map<string, Edge>>
  outgoing: Map<string, Set<string>>
}

/** 为已推断具体签名的图建立快速前向与反向有效连线索引（自动跳过类型不合法的边）。 */
export function indexResolvedGraph(graph: Graph): GraphIndex {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]))
  const incoming = new Map<string, Map<string, Edge>>()
  const outgoing = new Map<string, Set<string>>()
  for (const edge of graph.edges) {
    const target = nodes.get(edge.to)
    if (!target || !isKind(target.kind)) continue
    if (!portAcceptsType(target, edge.input, outputTypeOf(nodes.get(edge.from), edge.output))) continue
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

/** 编译与播放共用同一份有效连线规则；遇到临时不完整图时跳过失效端口。 */
export function indexGraph(graph: Graph): GraphIndex {
  return indexResolvedGraph(resolveGraph(graph) ?? graph)
}

/** 收集目标节点的所有上游祖先节点标识（不含目标自身，按字典序稳定返回）。 */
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
 * 计算目标节点及其全部祖先子图的稳定结构缓存键。
 * 包含子图内各节点的 `kind`、解析后的 `signature` 与连线拓扑；本地参数值经共享 uniform 动态更新，不进入缓存键。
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

/** 收集指定起始节点集合所影响到的所有节点标识（包含自身及全部传递下游节点）。 */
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

/** 基于已有邻接索引判断目标节点的上游子图是否依赖时间动画节点。 */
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

/** 仅跟踪目标节点可达的时间上游，避免无关时钟节点触发静态预览重绘。 */
export function usesTime(graph: Graph, targetId: string): boolean {
  return usesTimeFromIndex(indexGraph(graph), targetId)
}
