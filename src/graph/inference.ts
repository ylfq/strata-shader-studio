import { laneCount, normalizeLane } from '../math/types'
import { definitionOf, isKind, nodeSignature, signatureOf } from './catalog'
import { inferSignatures, type Signature } from './constraints'
import type { Edge, GNode, Graph, Kind, NodeSignature, Params } from './types'

function toConstraintSignature(sig: NodeSignature, broadcast?: boolean): Signature {
  return {
    id: sig.id,
    inputs: sig.inputs,
    outputs: sig.outputs,
    ...(broadcast ? { broadcast: true } : {}),
  }
}

/** 返回该节点支持自动重载时的候选签名列表（当前默认签名始终排首位）。 */
export function overloadSignatures(kind: Kind, preferredSignatureId?: string): readonly NodeSignature[] {
  if (!isKind(kind)) return []
  const def = definitionOf(kind)
  const base = signatureOf(kind, preferredSignatureId)
  if (!def.overloadable || def.signatures.length <= 1) return [base]
  return [base, ...def.signatures.filter(s => s.id !== base.id)]
}

/** 按目标签名迁移参数：标量扩展到各分量，向量缺少的分量取新签名默认值。 */
export function adaptParamsForSignature(node: GNode, signature: NodeSignature): Params {
  const params: Params = {}
  for (const { key, type } of signature.inputs) {
    const fallback = signature.defaults[key]
    if (fallback === undefined) continue
    const original = node.params[key]
    const lane = (i: number) => {
      const value = Array.isArray(original) ? original[i] : original
      const initial = Array.isArray(fallback) ? fallback[i] : fallback
      return normalizeLane(Number(value ?? initial), type)
    }
    params[key] = laneCount(type) === 1 ? lane(0) : Array.from({ length: laneCount(type) }, (_, i) => lane(i))
  }
  return params
}

/** 标量扩展到各分量，向量缺少的分量取新签名默认值，最后应用该签名的手动编辑。 */
function withSignature(node: GNode, signature: NodeSignature): GNode {
  const base = nodeSignature(node)
  if (signature.id === base.id) return node
  return {
    ...node,
    signature: signature.id,
    params: { ...adaptParamsForSignature(node, signature), ...node.overloadParams?.[signature.id] },
  }
}

/** 返回在当前连线约束下，指定节点可合法切换的全部签名 ID。 */
export function compatibleSignatures(graph: Graph, nodeId: string): readonly string[] {
  const node = graph.nodes.find(n => n.id === nodeId)
  if (!node || !isKind(node.kind)) return []
  const def = definitionOf(node.kind)
  if (def.signatures.length <= 1) return [def.signatures[0]!.id]
  const baseChoices = new Map<string, Signature[]>()
  for (const n of graph.nodes) {
    if (!isKind(n.kind) || baseChoices.has(n.id)) return []
    const d = definitionOf(n.kind)
    baseChoices.set(
      n.id,
      overloadSignatures(n.kind, n.signature).map(s => toConstraintSignature(s, d.broadcast)),
    )
  }
  return def.signatures
    .filter(sig => {
      const test = new Map(baseChoices)
      test.set(nodeId, [toConstraintSignature(sig, def.broadcast)])
      return inferSignatures(test, graph.edges) !== null
    })
    .map(sig => sig.id)
}

/** 生成当前连线下的具体签名视图。保存、撤销和再次换线都使用原图。 */
export function resolveGraph(graph: Graph): Graph | null {
  const choices = new Map<string, Signature[]>()
  for (const node of graph.nodes) {
    if (!isKind(node.kind) || choices.has(node.id)) return null
    const def = definitionOf(node.kind)
    const variants = overloadSignatures(node.kind, node.signature).map(sig =>
      toConstraintSignature(sig, def.broadcast),
    )
    choices.set(node.id, variants)
  }
  const resolved = inferSignatures(choices, graph.edges)
  if (!resolved) return null
  const nodes = graph.nodes.map(node => withSignature(node, signatureOf(node.kind, resolved.get(node.id)!.id)))
  return { nodes, edges: graph.edges }
}

/** 生成已通过整图校验的连线列表。编辑器直接提交这份结果，失败时保留原图。 */
export function connectedEdges(
  graph: Graph,
  from: string,
  to: string,
  input: string,
  output?: string,
): Edge[] | null {
  const edges = graph.edges.filter(e => e.to !== to || e.input !== input)
  edges.push(output === undefined ? { from, to, input } : { from, to, input, output })
  return resolveGraph({ nodes: graph.nodes, edges }) ? edges : null
}

export function canConnect(graph: Graph, from: string, to: string, input: string, output?: string): boolean {
  return connectedEdges(graph, from, to, input, output) !== null
}
