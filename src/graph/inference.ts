import { mathByKind, operationAliases, shortcutNames } from '../math/registry'
import { laneCount, laneType, normalizeLane } from '../math/types'
import { definitionOf, defaultsOf, nodeKinds, outputPorts } from './catalog'
import { inferSignatures, type Signature } from './constraints'
import type { Edge, GNode, Graph, Kind, Params } from './types'

function operationName(kind: Kind): string {
  const spec = mathByKind[kind]
  if (!spec) return shortcutNames[kind] ?? 'fixed:' + kind
  // 构造器与常量固定类型。转换节点保留目标元素类型，允许输入类型和向量宽度变化。
  if (/^(make|splat|value)/.test(spec.id)) return 'fixed:' + kind
  if (spec.id.startsWith('bitcast')) return 'bitcast:' + laneType(spec.output)
  if (spec.id.startsWith('cast')) return 'cast:' + laneType(spec.output)
  if (spec.name.includes(' × ')) return '*'
  return operationAliases[spec.name] ?? spec.name
}

const families = new Map<string, Signature[]>()
const candidates = new Map<Kind, Signature[]>()
for (const kind of nodeKinds) {
  const inputs = definitionOf(kind).inputs
  // 运算符相同也要核对端口键，例如取负和减法共用减号。
  const key = operationName(kind) + ':' + inputs.map(p => p.key).join(',')
  const family = families.get(key) ?? []
  family.push({ kind, inputs, outputs: outputPorts(kind) })
  families.set(key, family)
}
for (const family of families.values()) {
  for (const signature of family)
    candidates.set(signature.kind, [signature, ...family.filter(s => s !== signature)])
}

export function overloadKinds(kind: Kind): readonly Kind[] {
  return candidates.get(kind)?.map(s => s.kind) ?? []
}

/** 标量扩展到各分量，向量缺少的分量取新签名默认值，最后应用该签名的手动编辑。 */
function withSignature(node: GNode, signature: Signature): GNode {
  const { kind, inputs } = signature
  if (kind === node.kind) return node
  const params: Params = {}
  for (const { key, type } of inputs) {
    const original = node.params[key]
    const fallback = defaultsOf(kind)[key]
    const lane = (i: number) => {
      const value = Array.isArray(original) ? original[i] : original
      const initial = Array.isArray(fallback) ? fallback[i] : fallback
      return normalizeLane(Number(value ?? initial), type)
    }
    params[key] = laneCount(type) === 1 ? lane(0) : Array.from({ length: laneCount(type) }, (_, i) => lane(i))
  }
  return { ...node, kind, params: { ...params, ...node.overloadParams?.[kind] } }
}

/** 生成当前连线下的具体签名视图。保存、撤销和再次换线都使用原图。 */
export function resolveGraph(graph: Graph): Graph | null {
  const choices = new Map<string, Signature[]>()
  for (const node of graph.nodes) {
    const variants = candidates.get(node.kind)
    if (!variants || choices.has(node.id)) return null
    choices.set(node.id, variants)
  }
  const resolved = inferSignatures(choices, graph.edges)
  if (!resolved) return null
  const nodes = graph.nodes.map(node => withSignature(node, resolved.get(node.id)!))
  return { nodes, edges: graph.edges }
}

/** 生成已通过整图校验的连线列表。编辑器直接提交这份结果，失败时保留原图。 */
export function connectedEdges(
  graph: Graph,
  from: string,
  to: string,
  input: string,
  output?: string
): Edge[] | null {
  const edges = graph.edges.filter(e => e.to !== to || e.input !== input)
  edges.push(output === undefined ? { from, to, input } : { from, to, input, output })
  return resolveGraph({ nodes: graph.nodes, edges }) ? edges : null
}

export function canConnect(graph: Graph, from: string, to: string, input: string, output?: string): boolean {
  return connectedEdges(graph, from, to, input, output) !== null
}
