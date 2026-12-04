import { ref, type Ref } from 'vue'
import { ReadbackBuffer, type ComputeNode, type Node, type StorageBufferNode } from 'three/webgpu'
import { bitcast, float, floatBitsToUint, Fn, instancedArray, select, uint } from 'three/tsl'
import { definitionOf, subgraphKey, type Graph, type GraphIndex, type Kind } from '../graph'
import type { ScalarType } from '../math/types'
import type { GPUContext } from './context'
import { buildLanes } from './expression'
import type { GPULane } from './mathGPU'
import type { UniformStore } from './uniforms'

/** 快捷标量节点标题下方显示的数学公式。 */
export const formulas: Partial<Record<Kind, string>> = {
  time: 't × speed + offset',
  value: 'float',
  add: 'A + B',
  subtract: 'A − B',
  product: 'A × B',
  divide: 'A ÷ B',
  sin: 'sin(A)',
  cos: 'cos(A)',
  abs: '|A|',
  min: 'min(A, B)',
  max: 'max(A, B)',
  fract: 'fract(A)',
}

const spatialKinds = new Set<Kind>([
  'uv',
  'marble',
  'wave',
  'checker',
  'noise',
  'perlin',
  'simplex',
  'ridged',
  'voronoi',
  'crackle',
  'white',
])

export interface NodeEvalInfo {
  spatial: boolean
  animated: boolean
  readoutType: ScalarType | null
}

export interface ReadoutItem {
  id: string
  type: ScalarType
}

export interface GraphReadoutPlan {
  nodes: Map<string, NodeEvalInfo>
  items: ReadoutItem[]
  hasAnimatedReadout: boolean
}

export function formatScalarReadout(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const size = Math.abs(value)
  if (size >= 1e6 || (size > 0 && size < 0.001)) return value.toExponential(2)
  return String(Number(value.toFixed(3)))
}

/** 分析每个节点的空间依赖、时间依赖以及是否需要标量数值读数。 */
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

    const spatial =
      spatialKinds.has(node.kind) ||
      deps.some(d => d.spatial) ||
      (node.kind === 'ramp' && !inputs?.has('factor'))
    const animated = node.kind === 'time' || deps.some(d => d.animated)

    const output = definitionOf(node.kind).output
    const scalarOutput =
      output === 'scalar' || output === 'int' || output === 'uint' || output === 'bool' ? output : null
    const isScalarMath = node.kind.startsWith('wgsl.') && scalarOutput !== null
    const readoutType = !spatial && scalarOutput && (formulas[node.kind] || isScalarMath) ? scalarOutput : null

    const info: NodeEvalInfo = { spatial, animated, readoutType }
    infoMap.set(id, info)
    return info
  }

  const items: ReadoutItem[] = []
  let hasAnimatedReadout = false
  for (const node of graph.nodes) {
    const info = evaluate(node.id)
    if (info.readoutType) {
      items.push({ id: node.id, type: info.readoutType })
      if (info.animated) hasAnimatedReadout = true
    }
  }
  return { nodes: infoMap, items, hasAnimatedReadout }
}

function encodeScalar(lane: GPULane, type: ScalarType): Node {
  switch (type) {
    case 'scalar':
      return floatBitsToUint(float(lane))
    case 'int':
      return bitcast(lane, 'uint')
    case 'uint':
      return lane
    case 'bool':
      return select(lane as Node<'bool'>, uint(1), uint(0))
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
 * 节点标量读数内核。
 * 将所有无空间依赖的标量节点合并为单次 compute 调用，通过双缓冲 ReadbackBuffer 异步回传。
 */
export class ReadoutKernel {
  readonly values: Ref<Record<string, string>> = ref({})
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

  private ensureKernel(index: GraphIndex, items: ReadoutItem[]): void {
    const key = JSON.stringify(items.map(item => [item.id, item.type, subgraphKey(index, item.id)]))
    if (key === this.kernelKey && this.computeNode && this.storageNode) return

    this.releaseKernel()
    const uniforms = new Set<string>()
    const out = instancedArray(items.length, 'uint')
    const compute = Fn(() => {
      items.forEach((item, i) => {
        const lane = buildLanes(index, item.id, this.store, float(0.5), float(0.5), this.store.seconds, uniforms)[0]!
        out.element(i).assign(encodeScalar(lane, item.type))
      })
    })().compute(1)

    this.kernelKey = key
    this.storageNode = out
    this.computeNode = compute
    this.usedUniforms = uniforms
  }

  dispatch(index: GraphIndex, items: ReadoutItem[]): void {
    if (items.length === 0) {
      this.needsCatchup = false
      if (Object.keys(this.values.value).length > 0) this.values.value = {}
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
    const byteLength = items.length * 4
    this.ensureSlotCapacity(slot, byteLength)
    this.ensureKernel(index, items)
    if (!this.computeNode || !this.storageNode) return

    const snapshot = items.slice()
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
        const count = snapshot.length
        const f32 = new Float32Array(bufferRef.buffer, 0, count)
        const i32 = new Int32Array(bufferRef.buffer, 0, count)
        const u32 = new Uint32Array(bufferRef.buffer, 0, count)
        const nextValues: Record<string, string> = {}
        for (let i = 0; i < count; i++) {
          const item = snapshot[i]!
          if (item.type === 'bool') nextValues[item.id] = String(u32[i] !== 0)
          else if (item.type === 'int') nextValues[item.id] = String(i32[i])
          else if (item.type === 'uint') nextValues[item.id] = String(u32[i])
          else nextValues[item.id] = formatScalarReadout(f32[i]!)
        }
        this.values.value = nextValues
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
