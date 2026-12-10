import { ref, shallowRef, watch, type Ref, type WatchStopHandle } from 'vue'
import type { CanvasTarget, MeshBasicNodeMaterial, UniformNode } from 'three/webgpu'
import { indexResolvedGraph, resolveGraph, usesTimeFromIndex } from '../graph'
import { showcaseGraph, type ShowcaseId } from '../editor/showcase'
import type { GPUContext, PreviewMode } from './context'
import { makeSurfaceMaterial } from './expression'
import { UniformStore } from './uniforms'

interface CompiledShowcaseProgram {
  readonly caseId: ShowcaseId
  readonly store: UniformStore
  readonly material: MeshBasicNodeMaterial
  readonly sphere: UniformNode<'float', number> | null
  readonly animated: boolean
}

interface ShowcaseSurface {
  readonly key: string
  caseId: ShowcaseId
  canvas: HTMLCanvasElement
  target: CanvasTarget
  width: number
  height: number
  mode: PreviewMode
  yaw: number
  autoSpin: boolean
  visible: boolean
  priority: number
  dirty: boolean
  hasDrawn: boolean
}

export interface ShowcaseSurfaceOptions {
  width: number
  height: number
  mode: PreviewMode
  yaw?: number
  autoSpin?: boolean
  visible: boolean
  priority?: number
}

/**
 * 案例库专用的多表面实时 WebGPU 渲染调度器。
 * 复用全局唯一 GPUContext 设备，按案例隔离 UniformStore 并缓存编译好的着色器材质，
 * 仅对视口内可见表面做串行异步预编译与按需动画渲染。
 */
export class ShowcaseRenderer {
  readonly playing: Ref<boolean>
  readonly seconds: Ref<number> = ref(2.4)
  readonly readyIds: Ref<ReadonlySet<ShowcaseId>> = shallowRef(new Set())
  readonly failedIds: Ref<ReadonlySet<ShowcaseId>> = shallowRef(new Set())

  private readonly ctx: GPUContext
  private readonly surfaces = new Map<string, ShowcaseSurface>()
  private readonly programs = new Map<ShowcaseId, CompiledShowcaseProgram>()
  private readonly compiling = new Set<ShowcaseId>()
  private readonly failed = new Set<ShowcaseId>()

  private unsubRecovered: (() => void) | null = null
  private stopStatusWatch: WatchStopHandle | null = null
  private rafId = 0
  private lastTick = 0
  private lastDraw = 0
  private pausedForModal = false
  private disposed = false

  constructor(ctx: GPUContext) {
    this.ctx = ctx
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.playing = ref(!reduceMotion)

    this.unsubRecovered = this.ctx.onRecovered(() => {
      this.resetPrograms()
      for (const surface of this.surfaces.values()) {
        surface.target = this.ctx.attach(surface.canvas)
        surface.dirty = true
        surface.hasDrawn = false
      }
      this.pumpCompile()
      this.schedule()
    })

    this.stopStatusWatch = watch(this.ctx.status, (status) => {
      if (status === 'ready') {
        this.pumpCompile()
        this.schedule()
      }
    })

    document.addEventListener('visibilitychange', this.handleVisibility)
  }

  private readonly handleVisibility = (): void => {
    if (document.hidden) {
      this.stopRaf()
    } else {
      this.lastTick = 0
      this.schedule()
    }
  }

  setPlaying(next: boolean): void {
    if (this.playing.value === next) return
    this.playing.value = next
    this.lastTick = 0
    if (next) this.schedule()
  }

  setTime(nextSeconds: number): void {
    if (!Number.isFinite(nextSeconds) || nextSeconds < 0) return
    this.seconds.value = nextSeconds
    this.lastTick = 0
    for (const surface of this.surfaces.values()) {
      const program = this.programs.get(surface.caseId)
      if (program?.animated || (surface.mode === 'sphere' && surface.autoSpin)) {
        surface.dirty = true
      }
    }
    this.schedule()
  }

  /** 沉浸预览打开时暂停网格底层重绘，将全部 GPU 帧预算留给大图预览。 */
  setModalActive(active: boolean): void {
    if (this.pausedForModal === active) return
    this.pausedForModal = active
    if (!active) {
      for (const surface of this.surfaces.values()) {
        if (surface.priority > 0) surface.dirty = true
      }
      this.pumpCompile()
    }
    this.schedule()
  }

  attach(key: string, caseId: ShowcaseId, canvas: HTMLCanvasElement, options: ShowcaseSurfaceOptions): void {
    const existing = this.surfaces.get(key)
    if (existing) {
      if (existing.canvas === canvas) {
        this.update(key, { caseId, ...options })
        return
      }
      this.ctx.detach(existing.target)
      this.surfaces.delete(key)
    }

    const surface: ShowcaseSurface = {
      key,
      caseId,
      canvas,
      target: this.ctx.attach(canvas),
      width: Math.max(1, Math.round(options.width)),
      height: Math.max(1, Math.round(options.height)),
      mode: options.mode,
      yaw: options.yaw ?? 0,
      autoSpin: options.autoSpin ?? false,
      visible: options.visible,
      priority: options.priority ?? 1,
      dirty: true,
      hasDrawn: false,
    }
    this.surfaces.set(key, surface)
    this.pumpCompile()
    this.schedule()
  }

  update(
    key: string,
    patch: Partial<ShowcaseSurfaceOptions & { caseId: ShowcaseId }>,
  ): void {
    const surface = this.surfaces.get(key)
    if (!surface) return
    let changed = false
    if (patch.caseId !== undefined && patch.caseId !== surface.caseId) {
      surface.caseId = patch.caseId
      surface.hasDrawn = false
      changed = true
    }
    if (patch.width !== undefined) {
      const w = Math.max(1, Math.round(patch.width))
      if (surface.width !== w) {
        surface.width = w
        changed = true
      }
    }
    if (patch.height !== undefined) {
      const h = Math.max(1, Math.round(patch.height))
      if (surface.height !== h) {
        surface.height = h
        changed = true
      }
    }
    if (patch.mode !== undefined && surface.mode !== patch.mode) {
      surface.mode = patch.mode
      changed = true
    }
    if (patch.yaw !== undefined && surface.yaw !== patch.yaw) {
      surface.yaw = patch.yaw
      if (surface.mode === 'sphere') changed = true
    }
    if (patch.autoSpin !== undefined && surface.autoSpin !== patch.autoSpin) {
      surface.autoSpin = patch.autoSpin
      changed = true
    }
    if (patch.visible !== undefined && surface.visible !== patch.visible) {
      surface.visible = patch.visible
      if (patch.visible) changed = true
    }
    if (patch.priority !== undefined && surface.priority !== patch.priority) {
      surface.priority = patch.priority
      changed = true
    }
    if (changed) {
      surface.dirty = true
      this.pumpCompile()
      this.schedule()
    }
  }

  detach(key: string, canvas?: HTMLCanvasElement): void {
    const surface = this.surfaces.get(key)
    if (!surface) return
    if (canvas && surface.canvas !== canvas) return
    this.ctx.detach(surface.target)
    this.surfaces.delete(key)
  }

  private isSurfaceActive(surface: ShowcaseSurface): boolean {
    if (!surface.visible) return false
    if (this.pausedForModal && surface.priority > 0) return false
    return true
  }

  private syncReadyState(): void {
    this.readyIds.value = new Set(this.programs.keys())
    this.failedIds.value = new Set(this.failed)
  }

  /** 串行预编译可见案例的 WGSL 管线，避免并发争抢 GPUContext 的共享编译网格。 */
  private pumpCompile(): void {
    if (this.disposed || this.ctx.status.value !== 'ready' || this.compiling.size > 0) return

    let best: ShowcaseSurface | undefined
    for (const surface of this.surfaces.values()) {
      if (!this.isSurfaceActive(surface)) continue
      if (this.programs.has(surface.caseId) || this.failed.has(surface.caseId)) continue
      if (!best || surface.priority < best.priority) best = surface
    }
    if (!best) return

    const caseId = best.caseId
    const startEpoch = this.ctx.epoch
    this.compiling.add(caseId)
    void this.compileCase(caseId, startEpoch)
  }

  private async compileCase(caseId: ShowcaseId, startEpoch: number): Promise<void> {
    let built: CompiledShowcaseProgram | undefined
    try {
      const raw = showcaseGraph(caseId)
      const resolved = resolveGraph(raw) ?? raw
      const index = indexResolvedGraph(resolved)
      const out = resolved.nodes.find((n) => n.kind === 'output')
      const store = new UniformStore()
      const used = new Set<string>()
      const { material, sphere } = makeSurfaceMaterial(index, out, store, used, { sphere: true })
      store.sync(resolved, index.nodes)
      const animated = out ? usesTimeFromIndex(index, out.id) : false
      built = { caseId, store, material, sphere, animated }

      await this.ctx.compileMaterial(material)

      if (this.disposed || this.ctx.epoch !== startEpoch || this.programs.has(caseId)) {
        material.dispose()
        store.clear()
        return
      }
      this.programs.set(caseId, built)
      built = undefined
      for (const surface of this.surfaces.values()) {
        if (surface.caseId === caseId) surface.dirty = true
      }
      this.syncReadyState()
      this.schedule()
    } catch {
      if (built) {
        built.material.dispose()
        built.store.clear()
      }
      if (!this.disposed && this.ctx.epoch === startEpoch) {
        this.failed.add(caseId)
        this.syncReadyState()
      }
    } finally {
      this.compiling.delete(caseId)
      this.pumpCompile()
    }
  }

  private hasActiveAnimation(): boolean {
    if (!this.playing.value) return false
    for (const surface of this.surfaces.values()) {
      if (!this.isSurfaceActive(surface)) continue
      const program = this.programs.get(surface.caseId)
      if (!program) continue
      if (program.animated || (surface.mode === 'sphere' && surface.autoSpin)) return true
    }
    return false
  }

  private hasPendingDraw(): boolean {
    for (const surface of this.surfaces.values()) {
      if (!this.isSurfaceActive(surface)) continue
      if (surface.dirty && this.programs.has(surface.caseId)) return true
    }
    return false
  }

  private stopRaf(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
  }

  private schedule(): void {
    if (this.disposed || this.rafId || document.hidden || this.ctx.status.value !== 'ready') return
    if (!this.hasPendingDraw() && !this.hasActiveAnimation()) return
    this.rafId = window.requestAnimationFrame((now) => {
      this.rafId = 0
      this.tick(now)
    })
  }

  private tick(now: number): void {
    if (this.disposed || document.hidden || this.ctx.status.value !== 'ready') return

    const animated = this.hasActiveAnimation()
    const hasPending = this.hasPendingDraw()
    if (!animated && !hasPending) return

    const frameInterval = this.pausedForModal ? 1000 / 60 - 1 : 1000 / 30 - 1
    const shouldStep = animated && (this.lastDraw === 0 || now - this.lastDraw >= frameInterval)

    if (shouldStep) {
      if (this.lastTick > 0) {
        const dt = Math.min(0.1, Math.max(0, (now - this.lastTick) / 1000))
        this.seconds.value += dt
      }
      this.lastTick = now
      this.lastDraw = now
    } else if (!animated) {
      this.lastTick = 0
    }

    const t = this.seconds.value
    for (const surface of this.surfaces.values()) {
      if (!this.isSurfaceActive(surface)) continue
      const program = this.programs.get(surface.caseId)
      if (!program) continue
      const needsAnimatedFrame = shouldStep && (program.animated || (surface.mode === 'sphere' && surface.autoSpin))
      if (!surface.dirty && !needsAnimatedFrame) continue

      program.store.seconds.value = t
      if (program.sphere) program.sphere.value = surface.mode === 'sphere' ? 1 : 0
      const yaw = surface.mode === 'sphere' ? surface.yaw + (surface.autoSpin ? t * 0.38 : 0) : 0
      this.ctx.drawSurface(surface.target, surface.width, surface.height, program.material, surface.mode, yaw)
      surface.dirty = false
      surface.hasDrawn = true
    }

    if (this.hasPendingDraw() || this.hasActiveAnimation()) {
      this.schedule()
    }
  }

  private resetPrograms(): void {
    this.compiling.clear()
    this.failed.clear()
    for (const program of this.programs.values()) {
      program.material.dispose()
      program.store.clear()
    }
    this.programs.clear()
    this.syncReadyState()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopRaf()
    document.removeEventListener('visibilitychange', this.handleVisibility)
    this.unsubRecovered?.()
    this.unsubRecovered = null
    this.stopStatusWatch?.()
    this.stopStatusWatch = null
    for (const surface of this.surfaces.values()) {
      this.ctx.detach(surface.target)
    }
    this.surfaces.clear()
    this.resetPrograms()
  }
}
