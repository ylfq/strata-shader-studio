import { ref, type Ref } from 'vue'
import { ReadbackBuffer, VarNode, type ComputeNode, type Node, type StorageBufferNode } from 'three/webgpu'
import { bitcast, element, float, floatBitsToUint, Fn, instancedArray, select, split, uint, vec2 } from 'three/tsl'
import { definitionOf, nodeSignature, outputTypeOf, paramsOf, subgraphKey, type Graph, type GraphIndex } from '../graph'
import { components, laneCount, laneType, matrixSize, type MathType, type ScalarType } from '../math/types'
import type { GPUContext } from './context'
import { buildExpression } from './expression'
import type { UniformStore } from './uniforms'

export interface NodeEvalInfo {
  spatial: boolean
  animated: boolean
  readoutType: ScalarType | null
}

export interface PortReadout {
  type: MathType
  lanes: number[]
}

export interface ReadoutItem {
  key: string
  nodeId: string
  output: string | undefined
  type: MathType
  offset: number
  words: number
  forNodeReadout: boolean
}

export interface GraphReadoutPlan {
  nodes: Map<string, NodeEvalInfo>
  spatialNodes: Set<string>
  readoutNodeIds: Set<string>
  items: ReadoutItem[]
  totalWords: number
  hasAnimatedReadout: boolean
}

export function readoutPortKey(nodeId: string, output?: string): string {
  return output === undefined ? nodeId : `${nodeId}:${output}`
}

export function formatScalarReadout(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const size = Math.abs(value)
  if (size >= 1e6) return value.toExponential(2)
  const normalized = size < 0.005 ? 0 : value
  return normalized.toFixed(2)
}

export function formatTypedScalar(value: number, type: ScalarType): string {
  if (type === 'bool') return String(value !== 0)
  if (type === 'int' || type === 'uint') return String(Math.trunc(value))
  return formatScalarReadout(value)
}

/** 分析每个节点的空间依赖、时间依赖，以及标量读数与已连接属性实时读数计划。 */
export function planGraphReadouts(graph: Graph, index: GraphIndex): GraphReadoutPlan {
  const infoMap = new Map<string, NodeEvalInfo>()
  const active = new Set<string>()

  function evaluate(id: string): NodeEvalInfo {
    const cached = infoMap.get(id)
    if (cached) return cached
    const node = index.nodes.get(id)
    if (!node || active.has(id)) {
      return { spatial: false, animated: false, readoutType: null }
    }
    active.add(id)
    const inputs = index.incoming.get(id)
    const deps: NodeEvalInfo[] = []
    for (const edge of inputs?.values() ?? []) {
      deps.push(evaluate(edge.from))
    }
    active.delete(id)

    const def = definitionOf(node.kind)
    const connectedInputs = new Set(inputs?.keys() ?? [])
    const localSpatial = typeof def.spatial === 'function' ? def.spatial(connectedInputs) : Boolean(def.spatial)
    const spatial = localSpatial || deps.some(d => d.spatial)
    const animated = Boolean(def.animated) || deps.some(d => d.animated)

    const output = nodeSignature(node).output
    const scalarOutput =
      output === 'scalar' || output === 'int' || output === 'uint' || output === 'bool' ? output : null
    const readoutType = !spatial && scalarOutput && def.readout ? scalarOutput : null

    const info: NodeEvalInfo = { spatial, animated, readoutType }
    infoMap.set(id, info)
    return info
  }

  const spatialNodes = new Set<string>()
  const readoutNodeIds = new Set<string>()
  const itemMap = new Map<string, ReadoutItem>()
  let hasAnimatedReadout = false

  for (const node of graph.nodes) {
    const info = evaluate(node.id)
    if (info.spatial) spatialNodes.add(node.id)
    if (info.readoutType) {
      readoutNodeIds.add(node.id)
      const key = readoutPortKey(node.id)
      itemMap.set(key, {
        key,
        nodeId: node.id,
        output: undefined,
        type: info.readoutType,
        offset: 0,
        words: 1,
        forNodeReadout: true,
      })
      if (info.animated) hasAnimatedReadout = true
    }
  }

  // 为所有连接到非空间上游的参数端口收集实时值（按上游输出端口去重）。
  for (const node of graph.nodes) {
    const incoming = index.incoming.get(node.id)
    if (!incoming || incoming.size === 0) continue
    for (const param of paramsOf(node)) {
      const edge = incoming.get(param.key)
      if (!edge) continue
      const sourceInfo = evaluate(edge.from)
      if (sourceInfo.spatial) continue
      const sourceType = outputTypeOf(index.nodes.get(edge.from), edge.output)
      if (!sourceType) continue
      const key = readoutPortKey(edge.from, edge.output)
      if (!itemMap.has(key)) {
        itemMap.set(key, {
          key,
          nodeId: edge.from,
          output: edge.output,
          type: sourceType,
          offset: 0,
          words: laneCount(sourceType),
          forNodeReadout: false,
        })
      }
      if (sourceInfo.animated) hasAnimatedReadout = true
    }
  }

  const items = [...itemMap.values()]
  let totalWords = 0
  for (const item of items) {
    item.offset = totalWords
    totalWords += item.words
  }

  return { nodes: infoMap, spatialNodes, readoutNodeIds, items, totalWords, hasAnimatedReadout }
}

const matColumn = element as unknown as (matrix: Node, index: Node) => Node

function encodeScalar(value: Node, type: ScalarType): Node {
  switch (type) {
    case 'scalar':
      return floatBitsToUint(float(value as Node<'float'>))
    case 'int':
      return bitcast(value, 'uint')
    case 'uint':
      return value
    case 'bool':
      return select(value as Node<'bool'>, uint(1), uint(0))
  }
}

function encodeValue(out: StorageBufferNode<'uint'>, offset: number, value: Node, type: MathType): void {
  const mSize = matrixSize(type)
  if (mSize) {
    const m = new VarNode(value, null, true)
    for (let c = 0; c < mSize; c++) {
      const col = new VarNode(matColumn(m, uint(c)), null, true)
      for (let r = 0; r < mSize; r++) {
        out.element(offset + c * mSize + r).assign(encodeScalar(split(col, components[r]!), 'scalar'))
      }
    }
    return
  }
  const family = laneType(type)
  const count = laneCount(type)
  if (count === 1) {
    out.element(offset).assign(encodeScalar(value, family))
    return
  }
  const v = new VarNode(value, null, true)
  for (let k = 0; k < count; k++) {
    out.element(offset + k).assign(encodeScalar(split(v, components[k]!), family))
  }
}

function alignCapacity(bytes: number): number {
  let cap = 256
  while (cap < bytes) cap *= 2
  return cap
}

interface ReadbackSlot {
  buffer: ReadbackBuffer
  capacity: number
  busy: boolean
}

/**
 * 节点数值读数内核。
 * 将所有无空间依赖的标量输出及已连接属性的上游端口合并为单次 compute 调用，通过双缓冲 ReadbackBuffer 异步回传。
 */
export class ReadoutKernel {
  readonly values: Ref<Record<string, string>> = ref({})
  readonly portValues: Ref<Record<string, PortReadout>> = ref({})
  needsCatchup = false

  private readonly ctx: GPUContext
  private readonly store: UniformStore
  private readonly onCatchup: () => void

  private kernelKey = ''
  private computeNode: ComputeNode | null = null
  private storageNode: StorageBufferNode<'uint'> | null = null
  private usedUniforms = new Set<string>()

  private readonly slots: [ReadbackSlot, ReadbackSlot] = [
    { buffer: new ReadbackBuffer(256), capacity: 256, busy: false },
    { buffer: new ReadbackBuffer(256), capacity: 256, busy: false },
  ]
  private nextSeq = 0
  private appliedSeq = 0

  constructor(ctx: GPUContext, store: UniformStore, onCatchup: () => void) {
    this.ctx = ctx
    this.store = store
    this.onCatchup = onCatchup
  }

  private ensureSlotCapacity(slot: ReadbackSlot, requiredBytes: number): void {
    if (slot.capacity >= requiredBytes) return
    slot.buffer.dispose()
    const nextCap = alignCapacity(requiredBytes)
    slot.buffer = new ReadbackBuffer(nextCap)
    slot.capacity = nextCap
  }

  private ensureKernel(index: GraphIndex, items: ReadoutItem[], totalWords: number): void {
    const key = JSON.stringify(items.map(item => [item.key, item.type, subgraphKey(index, item.nodeId)]))
    if (key === this.kernelKey && this.computeNode && this.storageNode) return

    this.releaseKernel()
    const uniforms = new Set<string>()
    const out = instancedArray(totalWords, 'uint')
    const compute = Fn(() => {
      for (const item of items) {
        const value = buildExpression(
          index,
          item.nodeId,
          this.store,
          vec2(0.5, 0.5),
          this.store.seconds,
          uniforms,
          item.output,
        )
        encodeValue(out, item.offset, value, item.type)
      }
    })().compute(1)

    this.kernelKey = key
    this.storageNode = out
    this.computeNode = compute
    this.usedUniforms = uniforms
  }

  dispatch(index: GraphIndex, items: ReadoutItem[], totalWords: number): void {
    if (items.length === 0 || totalWords === 0) {
      this.needsCatchup = false
      if (Object.keys(this.values.value).length > 0) this.values.value = {}
      if (Object.keys(this.portValues.value).length > 0) this.portValues.value = {}
      return
    }
    const renderer = this.ctx.renderer
    if (!renderer || this.ctx.status.value !== 'ready') return

    const slot = this.slots.find(s => !s.busy)
    if (!slot) {
      this.needsCatchup = true
      return
    }

    this.needsCatchup = false
    const byteLength = totalWords * 4
    this.ensureSlotCapacity(slot, byteLength)
    this.ensureKernel(index, items, totalWords)
    if (!this.computeNode || !this.storageNode) return

    const snapshot = items.slice()
    const snapshotWords = totalWords
    const seq = ++this.nextSeq
    const epoch = this.ctx.epoch
    const bufferRef = slot.buffer
    slot.busy = true

    try {
      renderer.compute(this.computeNode)
    } catch {
      slot.busy = false
      return
    }

    void renderer
      .getArrayBufferAsync(this.storageNode.value, bufferRef, 0, byteLength)
      .then(() => {
        if (this.ctx.epoch !== epoch || seq <= this.appliedSeq || !bufferRef.buffer) return
        this.appliedSeq = seq
        const f32 = new Float32Array(bufferRef.buffer, 0, snapshotWords)
        const i32 = new Int32Array(bufferRef.buffer, 0, snapshotWords)
        const u32 = new Uint32Array(bufferRef.buffer, 0, snapshotWords)
        const nextValues: Record<string, string> = {}
        const nextPortValues: Record<string, PortReadout> = {}
        for (const item of snapshot) {
          const family = laneType(item.type)
          const lanes = new Array<number>(item.words)
          for (let k = 0; k < item.words; k++) {
            const pos = item.offset + k
            if (family === 'bool') lanes[k] = u32[pos] !== 0 ? 1 : 0
            else if (family === 'int') lanes[k] = i32[pos]!
            else if (family === 'uint') lanes[k] = u32[pos]!
            else lanes[k] = f32[pos]!
          }
          nextPortValues[item.key] = { type: item.type, lanes }
          if (item.forNodeReadout) {
            nextValues[item.nodeId] = formatTypedScalar(lanes[0]!, family)
          }
        }
        this.values.value = nextValues
        this.portValues.value = nextPortValues
      })
      .catch(() => {
        /* 设备重置期间的挂起回读安全丢弃 */
      })
      .finally(() => {
        if (bufferRef.buffer !== null) {
          try {
            bufferRef.release()
          } catch {
            /* 已销毁缓冲区无需重复释放 */
          }
        }
        if (slot.buffer === bufferRef) {
          slot.busy = false
        }
        if (this.needsCatchup && this.ctx.status.value === 'ready') {
          this.onCatchup()
        }
      })
  }

  private releaseKernel(): void {
    if (this.computeNode) {
      this.computeNode.dispose()
      this.computeNode = null
    }
    if (this.storageNode) {
      this.storageNode.value.dispose()
      this.storageNode = null
    }
    if (this.usedUniforms.size > 0) {
      this.store.release(this.usedUniforms)
      this.usedUniforms = new Set()
    }
    this.kernelKey = ''
  }

  reset(): void {
    this.releaseKernel()
    this.needsCatchup = false
    for (const slot of this.slots) {
      try {
        slot.buffer.dispose()
      } catch {
        /* 忽略旧设备关联缓冲区的销毁异常 */
      }
      slot.buffer = new ReadbackBuffer(slot.capacity)
      slot.busy = false
    }
  }

  dispose(): void {
    this.releaseKernel()
    for (const slot of this.slots) {
      try {
        slot.buffer.dispose()
      } catch {
        /* ignore */
      }
    }
  }
}
