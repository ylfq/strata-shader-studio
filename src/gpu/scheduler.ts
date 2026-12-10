import { shallowRef, watch, type InjectionKey, type Ref } from 'vue'
import type { CanvasTarget } from 'three/webgpu'
import {
  affectedDescendants,
  indexResolvedGraph,
  subgraphKey,
  usesTimeFromIndex,
  type Graph,
  type GraphIndex,
} from '../graph'
import { GPUContext, type PreviewMode } from './context'
import { exportGraphPNG, renderGraphBlob } from './export'
import { makeSurfaceMaterial } from './expression'
import { ProgramCache, type CompiledProgram } from './programs'
import { planGraphReadouts, ReadoutKernel, type GraphReadoutPlan } from './readouts'
import { UniformStore } from './uniforms'

interface ThumbnailSurface {
  nodeId: string
  canvas: HTMLCanvasElement
  target: CanvasTarget
  programKey: string
  activeProgramKey: string
  pixelSize: number
  dirty: boolean
  visible: boolean
  animated: boolean
}

interface MainSurface {
  canvas: HTMLCanvasElement
  target: CanvasTarget
  programKey: string
  activeProgramKey: string
  width: number
  height: number
  mode: PreviewMode
  yaw: number
  dirty: boolean
  animated: boolean
}

/**
 * 统一 GPU 帧调度与表面注册服务。
 * 只在存在脏表面或待派发读数时挂载 requestAnimationFrame，空闲时零开销。
 */
export class GPUService {
  readonly ctx = new GPUContext()
  readonly store = new UniformStore()
  readonly programs: ProgramCache
  readonly readoutKernel: ReadoutKernel

  /** 需要展示标量读数的节点 ID 集合。 */
  readonly readoutNodes: Ref<ReadonlySet<string>> = shallowRef(new Set())
  /** 输出随采样坐标（UV）逐像素变化的空间节点 ID 集合。 */
  readonly spatialNodes: Ref<ReadonlySet<string>> = shallowRef(new Set())
  /** 首次编译尚未产出首帧的缩略图节点 ID 集合（用于显示骨架占位）。 */
  readonly compilingNodes: Ref<ReadonlySet<string>> = shallowRef(new Set())

  private readonly thumbnails = new Map<string, ThumbnailSurface>()
  private mainSurface: MainSurface | null = null

  private graph: Graph = { nodes: [], edges: [] }
  private index: GraphIndex = { nodes: new Map(), incoming: new Map(), outgoing: new Map() }
  private readoutPlan: GraphReadoutPlan = {
    nodes: new Map(),
    spatialNodes: new Set(),
    readoutNodeIds: new Set(),
    items: [],
    totalWords: 0,
    hasAnimatedReadout: false,
  }
  private lastReadoutKey = ''

  private selectedId = ''
  private seconds = 0
  private storeNeedsSync = false
  private readoutsDirty = false
  private rafId = 0
  private disposed = false

  constructor() {
    this.programs = new ProgramCache(this.ctx, this.store, fullKey => this.handleProgramReady(fullKey))
    this.readoutKernel = new ReadoutKernel(this.ctx, this.store, () => this.wake())

    this.ctx.onRecovered(() => {
      this.programs.clear()
      this.store.clear()
      this.readoutKernel.reset()
      if (this.mainSurface) {
        this.mainSurface.target = this.ctx.attach(this.mainSurface.canvas)
        this.mainSurface.activeProgramKey = ''
        this.mainSurface.dirty = true
      }
      for (const surface of this.thumbnails.values()) {
        surface.target = this.ctx.attach(surface.canvas)
        surface.activeProgramKey = ''
        surface.dirty = true
      }
      this.lastReadoutKey = ''
      this.storeNeedsSync = true
      this.readoutsDirty = true
      this.syncCompilingSet()
      this.wake()
    })

    watch(this.ctx.status, status => {
      if (status === 'ready') this.wake()
    })
  }

  async init(): Promise<void> {
    await this.ctx.init()
    this.wake()
  }

  private outputNode() {
    return this.graph.nodes.find(n => n.kind === 'output')
  }

  private mainProgramKey(): string {
    const out = this.outputNode()
    return 'main:' + (out ? subgraphKey(this.index, out.id) : 'empty')
  }

  private thumbProgramKey(nodeId: string): string {
    return 'thumb:' + subgraphKey(this.index, nodeId)
  }

  private markAffectedDirty(changedNodes: ReadonlySet<string>): boolean {
    if (changedNodes.size === 0) return false
    const affected = affectedDescendants(this.index, changedNodes)
    let shouldWake = false

    const out = this.outputNode()
    if (this.mainSurface && out && affected.has(out.id)) {
      this.mainSurface.dirty = true
      shouldWake = true
    }

    for (const surface of this.thumbnails.values()) {
      if (affected.has(surface.nodeId)) {
        surface.dirty = true
        if (surface.visible) shouldWake = true
      }
    }

    if (this.readoutPlan.items.some(it => affected.has(it.nodeId))) {
      this.readoutsDirty = true
      shouldWake = true
    }

    return shouldWake
  }

  setGraph(resolved: Graph): void {
    this.graph = resolved
    this.index = indexResolvedGraph(resolved)
    this.readoutPlan = planGraphReadouts(resolved, this.index)

    const nextReadoutIds = this.readoutPlan.readoutNodeIds
    const prevReadoutIds = this.readoutNodes.value
    if (
      nextReadoutIds.size !== prevReadoutIds.size ||
      [...nextReadoutIds].some(id => !prevReadoutIds.has(id))
    ) {
      this.readoutNodes.value = nextReadoutIds
    }

    const nextSpatialIds = this.readoutPlan.spatialNodes
    const prevSpatialIds = this.spatialNodes.value
    if (
      nextSpatialIds.size !== prevSpatialIds.size ||
      [...nextSpatialIds].some(id => !prevSpatialIds.has(id))
    ) {
      this.spatialNodes.value = nextSpatialIds
    }

    const out = this.outputNode()
    const nextMainKey = this.mainProgramKey()
    const mainAnimated = out ? usesTimeFromIndex(this.index, out.id) : false
    if (this.mainSurface) {
      if (nextMainKey !== this.mainSurface.programKey) {
        this.mainSurface.dirty = true
      }
      this.mainSurface.programKey = nextMainKey
      this.mainSurface.animated = mainAnimated
    }

    for (const surface of this.thumbnails.values()) {
      const nextKey = this.thumbProgramKey(surface.nodeId)
      const nextAnimated = this.readoutPlan.nodes.get(surface.nodeId)?.animated ?? false
      if (nextKey !== surface.programKey) {
        surface.dirty = true
      }
      surface.programKey = nextKey
      surface.animated = nextAnimated
    }

    const nextReadoutKey = JSON.stringify(
      this.readoutPlan.items.map(it => [it.key, it.type, subgraphKey(this.index, it.nodeId)]),
    )
    if (nextReadoutKey !== this.lastReadoutKey) {
      this.readoutsDirty = true
      this.lastReadoutKey = nextReadoutKey
    }

    const changedParams = this.store.sync(resolved, this.index.nodes)
    this.markAffectedDirty(changedParams)

    this.syncCompilingSet()
    this.wake()
  }

  /** 节点属性修改时仅同步共享 uniform，并按受影响的下游表面按需唤醒渲染。 */
  syncParams(resolved?: Graph): void {
    if (resolved && resolved !== this.graph) {
      this.setGraph(resolved)
      return
    }
    const changed = this.store.sync(this.graph, this.index.nodes)
    if (this.markAffectedDirty(changed)) this.wake()
  }

  setSeconds(seconds: number): void {
    if (Object.is(this.seconds, seconds)) return
    this.seconds = seconds
    let anyDirty = false
    if (this.mainSurface?.animated) {
      this.mainSurface.dirty = true
      anyDirty = true
    }
    for (const surface of this.thumbnails.values()) {
      if (surface.animated) {
        surface.dirty = true
        anyDirty = true
      }
    }
    if (this.readoutPlan.hasAnimatedReadout) {
      this.readoutsDirty = true
      anyDirty = true
    }
    if (anyDirty) this.wake()
  }

  setSelected(nodeId: string): void {
    if (this.selectedId === nodeId) return
    this.selectedId = nodeId
    const surface = this.thumbnails.get(nodeId)
    if (surface && surface.visible && surface.dirty) {
      this.wake()
    }
  }

  attachMain(canvas: HTMLCanvasElement, width: number, height: number, mode: PreviewMode, yaw: number): void {
    if (this.mainSurface?.canvas === canvas) {
      this.configureMain(width, height, mode, yaw)
      return
    }
    if (this.mainSurface) {
      this.ctx.detach(this.mainSurface.target)
    }
    const out = this.outputNode()
    this.mainSurface = {
      canvas,
      target: this.ctx.attach(canvas),
      programKey: this.mainProgramKey(),
      activeProgramKey: '',
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      mode,
      yaw,
      dirty: true,
      animated: out ? usesTimeFromIndex(this.index, out.id) : false,
    }
    this.wake()
  }

  configureMain(width: number, height: number, mode: PreviewMode, yaw: number): void {
    const main = this.mainSurface
    if (!main) return
    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))
    if (main.width !== w || main.height !== h || main.mode !== mode || (mode === 'sphere' && main.yaw !== yaw)) {
      main.width = w
      main.height = h
      main.mode = mode
      main.yaw = yaw
      main.dirty = true
      this.wake()
    } else {
      main.yaw = yaw
    }
  }

  detachMain(canvas?: HTMLCanvasElement): void {
    if (!this.mainSurface) return
    if (canvas && this.mainSurface.canvas !== canvas) return
    this.ctx.detach(this.mainSurface.target)
    this.mainSurface = null
  }

  attachThumbnail(nodeId: string, canvas: HTMLCanvasElement, pixelSize: number, visible: boolean): void {
    const existing = this.thumbnails.get(nodeId)
    if (existing) {
      if (existing.canvas === canvas) {
        this.updateThumbnailState(nodeId, pixelSize, visible)
        return
      }
      this.ctx.detach(existing.target)
      this.thumbnails.delete(nodeId)
    }

    const surface: ThumbnailSurface = {
      nodeId,
      canvas,
      target: this.ctx.attach(canvas),
      programKey: this.thumbProgramKey(nodeId),
      activeProgramKey: '',
      pixelSize: Math.max(64, Math.min(320, Math.round(pixelSize))),
      dirty: true,
      visible,
      animated: this.readoutPlan.nodes.get(nodeId)?.animated ?? false,
    }
    this.thumbnails.set(nodeId, surface)
    this.syncCompilingSet()
    if (visible) this.wake()
  }

  updateThumbnailState(nodeId: string, pixelSize: number, visible: boolean): void {
    const surface = this.thumbnails.get(nodeId)
    if (!surface) return
    const clamped = Math.max(64, Math.min(320, Math.round(pixelSize)))
    let becameVisibleDirty = false
    if (surface.pixelSize !== clamped) {
      surface.pixelSize = clamped
      surface.dirty = true
    }
    if (surface.visible !== visible) {
      surface.visible = visible
      if (visible && surface.dirty) becameVisibleDirty = true
    }
    this.syncCompilingSet()
    if ((surface.visible && surface.dirty) || becameVisibleDirty) {
      this.wake()
    }
  }

  detachThumbnail(nodeId: string, canvas?: HTMLCanvasElement): void {
    const surface = this.thumbnails.get(nodeId)
    if (!surface) return
    if (canvas && surface.canvas !== canvas) return
    this.ctx.detach(surface.target)
    this.thumbnails.delete(nodeId)
    this.syncCompilingSet()
  }

  async exportPNG(size: number, seconds: number, filename: string): Promise<void> {
    await exportGraphPNG(this.ctx, this.store, this.graph, size, seconds, filename)
  }

  async renderBlob(width: number, height: number, seconds = 0, graphOverride?: Graph): Promise<Blob> {
    return renderGraphBlob(this.ctx, this.store, graphOverride ?? this.graph, width, height, seconds)
  }

  private handleProgramReady(fullKey: string): void {
    let matched = false
    this.storeNeedsSync = true
    if (this.mainSurface?.programKey === fullKey) {
      this.mainSurface.dirty = true
      matched = true
    }
    for (const surface of this.thumbnails.values()) {
      if (surface.programKey === fullKey) {
        surface.dirty = true
        matched = true
      }
    }
    this.syncCompilingSet()
    if (matched) this.wake()
  }

  private syncCompilingSet(): void {
    const next = new Set<string>()
    for (const surface of this.thumbnails.values()) {
      if (!surface.visible || surface.activeProgramKey !== '') continue
      if (!this.programs.get(surface.programKey)) {
        next.add(surface.nodeId)
      }
    }
    const prev = this.compilingNodes.value
    if (next.size !== prev.size || [...next].some(id => !prev.has(id))) {
      this.compilingNodes.value = next
    }
  }

  private buildMainProgram(index: GraphIndex, outId: string | undefined, fullKey: string): CompiledProgram {
    const out = outId ? index.nodes.get(outId) : undefined
    const uniforms = new Set<string>()
    const { material, sphere } = makeSurfaceMaterial(index, out, this.store, uniforms, {
      sphere: true,
    })
    return { fullKey, material, sphere, uniforms }
  }

  private buildThumbProgram(index: GraphIndex, nodeId: string, fullKey: string): CompiledProgram {
    const node = index.nodes.get(nodeId)
    const uniforms = new Set<string>()
    const { material, sphere } = makeSurfaceMaterial(index, node, this.store, uniforms, {
      sphere: false,
    })
    return { fullKey, material, sphere, uniforms }
  }

  private wake(): void {
    if (this.disposed || this.rafId || this.ctx.status.value !== 'ready') return
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = 0
      this.tick()
    })
  }

  private tick(): void {
    if (this.disposed || this.ctx.status.value !== 'ready') return

    if (this.storeNeedsSync) {
      this.storeNeedsSync = false
      this.markAffectedDirty(this.store.sync(this.graph, this.index.nodes))
    }
    this.store.seconds.value = this.seconds

    const snapshotIndex = this.index
    const outId = this.outputNode()?.id
    let compilingChanged = false

    // 1. 主预览（优先级 0）
    const main = this.mainSurface
    if (main && (main.dirty || main.activeProgramKey !== main.programKey)) {
      const mainKey = main.programKey
      const ready = this.programs.request(mainKey, 0, () => this.buildMainProgram(snapshotIndex, outId, mainKey))
      if (ready) {
        this.markAffectedDirty(this.store.sync(this.graph, this.index.nodes))
        if (ready.sphere) ready.sphere.value = main.mode === 'sphere' ? 1 : 0
        this.ctx.drawSurface(main.target, main.width, main.height, ready.material, main.mode, main.yaw)
        main.activeProgramKey = mainKey
        main.dirty = false
      }
    }

    // 2. 缩略图按优先级排序：选中节点 (1) > 其他可见节点 (2)
    const visibleThumbs: ThumbnailSurface[] = []
    for (const surface of this.thumbnails.values()) {
      if (!surface.visible) continue
      if (surface.dirty || surface.activeProgramKey !== surface.programKey) {
        visibleThumbs.push(surface)
      }
    }
    visibleThumbs.sort((a, b) => {
      const pa = a.nodeId === this.selectedId ? 1 : 2
      const pb = b.nodeId === this.selectedId ? 1 : 2
      return pa - pb
    })

    for (const surface of visibleThumbs) {
      const priority = surface.nodeId === this.selectedId ? 1 : 2
      const key = surface.programKey
      const nodeId = surface.nodeId
      const ready = this.programs.request(key, priority, () => this.buildThumbProgram(snapshotIndex, nodeId, key))
      if (ready) {
        const firstFrame = surface.activeProgramKey === ''
        this.ctx.drawSurface(surface.target, surface.pixelSize, surface.pixelSize, ready.material, 'plane', 0)
        surface.activeProgramKey = key
        surface.dirty = false
        if (firstFrame) compilingChanged = true
      } else if (surface.activeProgramKey === '') {
        compilingChanged = true
      }
    }

    if (compilingChanged) this.syncCompilingSet()

    // 3. 派发数值读数计算
    if (this.readoutsDirty || this.readoutKernel.needsCatchup) {
      this.readoutsDirty = false
      this.readoutKernel.dispatch(this.index, this.readoutPlan.items, this.readoutPlan.totalWords)
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
    if (this.mainSurface) {
      this.ctx.detach(this.mainSurface.target)
      this.mainSurface = null
    }
    for (const surface of this.thumbnails.values()) {
      this.ctx.detach(surface.target)
    }
    this.thumbnails.clear()
    this.programs.clear()
    this.readoutKernel.dispose()
    this.store.clear()
    await this.ctx.dispose()
  }
}

export const gpuServiceKey: InjectionKey<GPUService> = Symbol('StrataGPUService')
