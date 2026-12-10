/**
 * 拖线实时兼容端口探测器。
 * 先用一次 O(V+E) 祖先/后代可达性遍历预剪枝所有会形成环路的节点，再调用整图求解器做精确校验。
 */

import { solveGraphTypes } from './GraphTypeSolver'
import type { SolverEdge, SolverNode } from './SolverDiagnostics'

/** 计算画布中所有能与 `pending` 端口建立合法连线的异性端口标识集合（格式 `in:id:key` / `out:id:key`）。 */
export function findCompatiblePorts(
  nodes: readonly SolverNode[],
  edges: readonly SolverEdge[],
  pending: { id: string; input?: string | undefined; output?: string | undefined },
  candidatePorts: readonly { id: string; input?: string | undefined; output?: string | undefined }[],
): Set<string> {
  const result = new Set<string>()
  const pendingIsInput = pending.input !== undefined

  // 预计算连接后会产生环路的禁止节点集合
  const forbidden = new Set<string>([pending.id])
  const adj = new Map<string, string[]>()
  for (const e of edges) {
    // 若 pending 为输出端，目标不能是其上游祖先；若为输入端，目标不能是其下游后代
    const a = pendingIsInput ? e.from : e.to
    const b = pendingIsInput ? e.to : e.from
    let list = adj.get(a)
    if (!list) {
      list = []
      adj.set(a, list)
    }
    list.push(b)
  }
  const queue = [pending.id]
  while (queue.length > 0) {
    const cur = queue.pop()!
    for (const next of adj.get(cur) ?? []) {
      if (!forbidden.has(next)) {
        forbidden.add(next)
        queue.push(next)
      }
    }
  }

  for (const target of candidatePorts) {
    if (forbidden.has(target.id)) continue
    const edge: SolverEdge = pendingIsInput
      ? { from: target.id, output: target.output, to: pending.id, input: pending.input! }
      : { from: pending.id, output: pending.output, to: target.id, input: target.input! }
    const nextEdges = edges.filter(e => e.to !== edge.to || e.input !== edge.input)
    nextEdges.push(edge)
    if (solveGraphTypes(nodes, nextEdges).ok) {
      const key =
        target.input !== undefined
          ? `in:${target.id}:${target.input}`
          : `out:${target.id}:${target.output ?? ''}`
      result.add(key)
    }
  }

  return result
}
