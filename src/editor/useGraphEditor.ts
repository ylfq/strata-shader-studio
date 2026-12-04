import { computed, ref, watch } from 'vue'
import {
  connectedEdges,
  defaultParams,
  isPreviewEnabled,
  makeNode,
  resolveGraph,
  type GNode,
  type Graph,
  type Kind,
  type ParamValue,
  type Params,
} from '../graph'
import type { DocumentState } from './document'
import { useDocument } from './useDocument'

function initialSelection(graph: Graph): string {
  return (
    graph.nodes.find((n) => ['marble', 'voronoi', 'wave'].includes(n.kind))?.id ?? graph.nodes[0]?.id ?? ''
  )
}

/** 画布和预览读取推断后的图。所有写操作按节点 ID 回到原文档，保留默认签名。 */
export function useGraphEditor() {
  const { doc, saveStatus, canUndo, canRedo, remember, endTransaction, undo, redo } = useDocument()
  const graph = computed(() => doc.value.graph)
  const resolved = computed(() => resolveGraph(graph.value) ?? graph.value)
  const selected = ref(initialSelection(graph.value))
  const current = computed(() => resolved.value.nodes.find((n) => n.id === selected.value))
  const drivenInputs = computed(
    () => new Set(graph.value.edges.filter((e) => e.to === selected.value).map((e) => e.input))
  )

  // 撤销或重做可能移除选中节点。只在原选择失效时切换焦点。
  watch(
    doc,
    ({ graph }) => {
      if (graph.nodes.some((n) => n.id === selected.value)) return
      selected.value =
        graph.nodes.find((n) => n.kind !== 'uv' && n.kind !== 'output')?.id ?? graph.nodes[0]?.id ?? ''
    },
    { flush: 'sync' }
  )

  function select(id: string): void {
    selected.value = id
    endTransaction()
  }

  function replaceDocument(next: DocumentState, selection = initialSelection(next.graph)): void {
    remember()
    doc.value = next
    selected.value = selection
  }

  function renameDocument(name: string): void {
    if (name === doc.value.name) return
    remember()
    doc.value.name = name
  }

  /** 返回是否新增节点。每张图只有一个纹理输出，重复添加时定位已有节点。 */
  function addNode(kind: Kind, center: Pick<GNode, 'x' | 'y'>, exact = false): boolean {
    const nodes = graph.value.nodes
    if (kind === 'output') {
      const existing = nodes.find((n) => n.kind === 'output')
      if (existing) {
        select(existing.id)
        return false
      }
    }
    let x = exact ? Math.round(center.x) : Math.round(center.x - 85)
    let y = exact ? Math.round(center.y) : Math.round(center.y - 55)
    if (!exact) {
      while (nodes.some((n) => Math.abs(n.x - x) < 40 && Math.abs(n.y - y) < 40)) {
        x += 30
        y += 34
      }
    }
    remember()
    const node = makeNode(kind, x, y)
    nodes.push(node)
    selected.value = node.id
    return true
  }

  function move(id: string, x: number, y: number): void {
    const node = graph.value.nodes.find((n) => n.id === id)
    if (!node || (node.x === x && node.y === y)) return
    remember('move:' + id)
    node.x = x
    node.y = y
  }

  function removeNode(): void {
    const node = current.value
    if (!node || node.kind === 'output') return
    remember()
    graph.value.edges = graph.value.edges.filter((e) => e.from !== node.id && e.to !== node.id)
    graph.value.nodes = graph.value.nodes.filter((n) => n.id !== node.id)
    selected.value = graph.value.nodes[0]?.id ?? ''
  }

  /** 先验证替换后的整张图，再一次性提交新连线，防止失败时丢失原连接。 */
  function connect(from: string, to: string, input: string, output?: string): boolean {
    const edges = graph.value.edges
    if (edges.some((e) => e.from === from && e.output === output && e.to === to && e.input === input))
      return true
    const next = connectedEdges(graph.value, from, to, input, output)
    if (!next) return false
    remember()
    graph.value.edges = next
    return true
  }

  function disconnect(to: string, input: string): void {
    const next = graph.value.edges.filter((e) => e.to !== to || e.input !== input)
    if (next.length === graph.value.edges.length) return
    remember()
    graph.value.edges = next
  }

  function togglePreview(id: string): void {
    const node = graph.value.nodes.find((n) => n.id === id)
    if (!node) return
    remember()
    node.preview = !isPreviewEnabled(node)
  }

  // 每个推断签名只记录用户覆盖的值。断线或换回之前的签名时恢复相应参数。
  function editableParams(node: GNode, kind: Kind): Params {
    if (node.kind === kind) return node.params
    node.overloadParams ??= {}
    node.overloadParams[kind] ??= {}
    return node.overloadParams[kind]
  }

  function editNodeParam(id: string, key: string, value: ParamValue): void {
    const node = graph.value.nodes.find((n) => n.id === id)
    const active = resolved.value.nodes.find((n) => n.id === id)
    if (!node || !active || active.params[key] === value) return
    if (graph.value.edges.some((e) => e.to === id && e.input === key)) return
    remember(id + ':' + key)
    editableParams(node, active.kind)[key] = value
  }

  function resetParams(): void {
    const node = graph.value.nodes.find((n) => n.id === selected.value)
    const active = current.value
    if (!node || !active) return
    remember()
    Object.assign(editableParams(node, active.kind), defaultParams(active.kind))
  }

  return {
    doc,
    graph,
    resolved,
    selected,
    current,
    drivenInputs,
    saveStatus,
    canUndo,
    canRedo,
    undo,
    redo,
    endTransaction,
    replaceDocument,
    renameDocument,
    select,
    addNode,
    move,
    removeNode,
    connect,
    disconnect,
    togglePreview,
    editNodeParam,
    resetParams,
  }
}
