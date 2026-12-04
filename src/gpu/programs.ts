import type { MeshBasicNodeMaterial, UniformNode } from 'three/webgpu'
import type { GPUContext } from './context'
import type { UniformStore } from './uniforms'

export interface CompiledProgram {
  readonly fullKey: string
  readonly material: MeshBasicNodeMaterial
  readonly sphere: UniformNode<'float', number> | null
  readonly uniforms: Set<string>
}

interface PendingJob {
  fullKey: string
  priority: number
  epoch: number
  build: () => CompiledProgram
}

const MAX_PROGRAMS = 64
const MAX_CONCURRENT = 3

/**
 * 着色器程序缓存。
 * 按「用途 + 目标节点祖先子图结构」做 LRU 复用，通过 compileAsync 并发预编译，不阻塞主线程。
 */
export class ProgramCache {
  private readonly ready = new Map<string, CompiledProgram>()
  private readonly queued = new Map<string, PendingJob>()
  private readonly inFlight = new Set<string>()
  private readonly ctx: GPUContext
  private readonly store: UniformStore
  private readonly onReady: (fullKey: string) => void
  private generation = 0

  constructor(ctx: GPUContext, store: UniformStore, onReady: (fullKey: string) => void) {
    this.ctx = ctx
    this.store = store
    this.onReady = onReady
  }

  get(fullKey: string): CompiledProgram | undefined {
    const hit = this.ready.get(fullKey)
    if (!hit) return undefined
    // 刷新 LRU 顺序
    this.ready.delete(fullKey)
    this.ready.set(fullKey, hit)
    return hit
  }

  isPending(fullKey: string): boolean {
    return this.inFlight.has(fullKey) || this.queued.has(fullKey)
  }

  request(fullKey: string, priority: number, build: () => CompiledProgram): CompiledProgram | undefined {
    const cached = this.get(fullKey)
    if (cached) return cached
    if (this.inFlight.has(fullKey)) return undefined

    const existing = this.queued.get(fullKey)
    if (existing) {
      if (priority < existing.priority) existing.priority = priority
      existing.build = build
      return undefined
    }

    this.queued.set(fullKey, {
      fullKey,
      priority,
      epoch: this.ctx.epoch,
      build,
    })
    this.pump()
    return undefined
  }

  private pump(): void {
    if (this.ctx.status.value !== 'ready') return
    while (this.inFlight.size < MAX_CONCURRENT && this.queued.size > 0) {
      let best: PendingJob | undefined
      for (const job of this.queued.values()) {
        if (!best || job.priority < best.priority) best = job
      }
      if (!best) break
      this.queued.delete(best.fullKey)
      void this.compileJob(best)
    }
  }

  private async compileJob(job: PendingJob): Promise<void> {
    const startGen = this.generation
    const startEpoch = this.ctx.epoch
    if (job.epoch !== startEpoch || this.ctx.status.value !== 'ready') return

    this.inFlight.add(job.fullKey)
    let built: CompiledProgram | undefined
    try {
      built = job.build()
      await this.ctx.compileMaterial(built.material)
      if (this.generation !== startGen || this.ctx.epoch !== startEpoch || this.ready.has(job.fullKey)) {
        this.disposeEntry(built)
        return
      }
      this.insert(built)
      built = undefined
      this.onReady(job.fullKey)
    } catch {
      if (built) this.disposeEntry(built)
    } finally {
      this.inFlight.delete(job.fullKey)
      this.pump()
    }
  }

  private insert(program: CompiledProgram, pinned?: ReadonlySet<string>): void {
    this.ready.set(program.fullKey, program)
    while (this.ready.size > MAX_PROGRAMS) {
      let victimKey: string | undefined
      for (const key of this.ready.keys()) {
        if (!pinned?.has(key)) {
          victimKey = key
          break
        }
      }
      victimKey ??= this.ready.keys().next().value
      if (!victimKey || victimKey === program.fullKey) break
      const victim = this.ready.get(victimKey)
      this.ready.delete(victimKey)
      if (victim) this.disposeEntry(victim)
    }
  }

  private disposeEntry(entry: CompiledProgram): void {
    entry.material.dispose()
    this.store.release(entry.uniforms)
  }

  clear(): void {
    this.generation++
    this.queued.clear()
    for (const entry of this.ready.values()) {
      this.disposeEntry(entry)
    }
    this.ready.clear()
  }
}
