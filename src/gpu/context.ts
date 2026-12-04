import { ref, type Ref } from 'vue'
import {
  CanvasTarget,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  WebGPUCoordinateSystem,
  WebGPURenderer,
} from 'three/webgpu'

export type PreviewMode = 'plane' | 'sphere'
export type GPUStatus = 'initializing' | 'ready' | 'lost' | 'recovering' | 'failed'

/**
 * 全局唯一的 WebGPU 渲染器与设备上下文。
 * 管理所有画布的 CanvasTarget 挂载、离屏编译及设备丢失后的自动重建。
 */
export class GPUContext {
  readonly status: Ref<GPUStatus> = ref('initializing')
  readonly lastError: Ref<string> = ref('')
  epoch = 0

  renderer: WebGPURenderer | null = null
  private defaultTarget: CanvasTarget | null = null
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  private readonly planeGeometry = new PlaneGeometry(2, 2)
  private readonly sphereGeometry = new SphereGeometry(1, 96, 64)
  private readonly starterMaterial = new MeshBasicNodeMaterial()
  private readonly mesh: Mesh<PlaneGeometry | SphereGeometry, MeshBasicNodeMaterial>

  private readonly compileScene = new Scene()
  private readonly compileCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  private readonly compileMesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>

  private readonly recoveryListeners = new Set<() => void>()
  private consecutiveFailures = 0
  private recoveringPromise: Promise<void> | null = null
  private disposed = false

  constructor() {
    this.camera.position.z = 3
    this.compileCamera.position.z = 3
    this.mesh = new Mesh<PlaneGeometry | SphereGeometry, MeshBasicNodeMaterial>(this.planeGeometry, this.starterMaterial)
    this.scene.add(this.mesh)
    this.compileMesh = new Mesh(this.planeGeometry, this.starterMaterial)
    this.compileScene.add(this.compileMesh)
  }

  onRecovered(listener: () => void): () => void {
    this.recoveryListeners.add(listener)
    return () => this.recoveryListeners.delete(listener)
  }

  async init(): Promise<void> {
    await this.setupRenderer()
  }

  private async setupRenderer(): Promise<void> {
    const renderer = new WebGPURenderer({ alpha: false, antialias: true })
    try {
      await renderer.init()
      if (renderer.coordinateSystem !== WebGPUCoordinateSystem) {
        throw new Error('当前环境未能启用 WebGPU 后端')
      }
    } catch (err) {
      try {
        await renderer.dispose()
      } catch {
        /* 忽略销毁半初始化渲染器时的次生异常 */
      }
      throw err
    }

    if (this.disposed) {
      await renderer.dispose()
      return
    }

    renderer.setClearColor(0x151716, 1)
    const defaultTarget = renderer.getCanvasTarget()
    defaultTarget.setPixelRatio(1)
    defaultTarget.setSize(4, 4, false)

    const createdEpoch = ++this.epoch
    renderer.onDeviceLost = () => {
      if (this.disposed || this.epoch !== createdEpoch) return
      void this.recover()
    }
    renderer.onError = message => {
      if (this.disposed || this.epoch !== createdEpoch) return
      this.lastError.value = '图形设备报告错误：' + message
    }

    this.renderer = renderer
    this.defaultTarget = defaultTarget
    this.lastError.value = ''
    this.status.value = 'ready'
  }

  private async destroyCurrentRenderer(): Promise<void> {
    const old = this.renderer
    this.renderer = null
    this.defaultTarget = null
    if (!old) return
    old.onDeviceLost = () => {}
    old.onError = () => {}
    this.mesh.material = this.starterMaterial
    this.compileMesh.material = this.starterMaterial
    try {
      await old.dispose()
    } catch {
      /* 设备丢失后释放旧资源可能抛错，安全忽略 */
    }
  }

  async recover(): Promise<void> {
    if (this.disposed) return
    if (this.recoveringPromise) return this.recoveringPromise

    this.status.value = 'lost'
    this.recoveringPromise = (async () => {
      this.status.value = 'recovering'
      await this.destroyCurrentRenderer()

      while (!this.disposed && this.consecutiveFailures < 3) {
        const delay = [150, 400, 800][this.consecutiveFailures] ?? 800
        await new Promise(resolve => window.setTimeout(resolve, delay))
        if (this.disposed) return
        try {
          await this.setupRenderer()
          this.consecutiveFailures = 0
          for (const listener of this.recoveryListeners) listener()
          return
        } catch (err) {
          this.consecutiveFailures++
          this.lastError.value = String(err instanceof Error ? err.message : err)
        }
      }

      if (!this.disposed) {
        this.status.value = 'failed'
      }
    })().finally(() => {
      this.recoveringPromise = null
    })

    return this.recoveringPromise
  }

  async retry(): Promise<void> {
    if (this.disposed || this.recoveringPromise) return
    this.consecutiveFailures = 0
    await this.recover()
  }

  attach(canvas: HTMLCanvasElement): CanvasTarget {
    const target = new CanvasTarget(canvas)
    target.setPixelRatio(1)
    return target
  }

  detach(target: CanvasTarget): void {
    if (this.renderer && this.defaultTarget && this.renderer.getCanvasTarget() === target) {
      this.renderer.setCanvasTarget(this.defaultTarget)
    }
    target.dispose()
  }

  drawSurface(
    target: CanvasTarget,
    width: number,
    height: number,
    material: MeshBasicNodeMaterial,
    mode: PreviewMode = 'plane',
    yaw = 0,
  ): void {
    const renderer = this.renderer
    const defaultTarget = this.defaultTarget
    if (!renderer || !defaultTarget || this.status.value !== 'ready') return

    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))

    renderer.setRenderTarget(null)
    renderer.setCanvasTarget(target)
    try {
      // 必须在成为当前 CanvasTarget 后再调整尺寸，使后端同步失效旧帧缓冲附件。
      if (target.domElement.width !== w || target.domElement.height !== h) {
        target.setSize(w, h, false)
      }
      const aspect = w / h
      this.camera.left = -aspect
      this.camera.right = aspect
      this.camera.top = 1
      this.camera.bottom = -1
      this.camera.updateProjectionMatrix()

      const globe = mode === 'sphere'
      this.mesh.geometry = globe ? this.sphereGeometry : this.planeGeometry
      this.mesh.material = material
      if (globe) this.mesh.scale.setScalar(0.86 * Math.min(aspect, 1))
      else this.mesh.scale.set(aspect, 1, 1)
      this.mesh.rotation.y = globe ? yaw : 0
      renderer.render(this.scene, this.camera)
    } finally {
      this.mesh.material = this.starterMaterial
      renderer.setCanvasTarget(defaultTarget)
    }
  }

  async compileMaterial(material: MeshBasicNodeMaterial): Promise<void> {
    const renderer = this.renderer
    const defaultTarget = this.defaultTarget
    if (!renderer || !defaultTarget || this.status.value !== 'ready') {
      throw new Error('渲染器尚未就绪')
    }
    renderer.setRenderTarget(null)
    renderer.setCanvasTarget(defaultTarget)
    this.compileMesh.material = material
    try {
      await renderer.compileAsync(this.compileScene, this.compileCamera)
    } finally {
      if (this.compileMesh.material === material) {
        this.compileMesh.material = this.starterMaterial
      }
    }
  }

  renderToTarget(material: MeshBasicNodeMaterial, renderTarget: Parameters<WebGPURenderer['setRenderTarget']>[0]): void {
    const renderer = this.renderer
    const defaultTarget = this.defaultTarget
    if (!renderer || !defaultTarget || this.status.value !== 'ready') {
      throw new Error('渲染器尚未就绪')
    }
    this.camera.left = -1
    this.camera.right = 1
    this.camera.top = 1
    this.camera.bottom = -1
    this.camera.updateProjectionMatrix()
    this.mesh.geometry = this.planeGeometry
    this.mesh.scale.set(1, 1, 1)
    this.mesh.rotation.y = 0
    this.mesh.material = material

    renderer.setCanvasTarget(defaultTarget)
    renderer.setRenderTarget(renderTarget)
    try {
      renderer.render(this.scene, this.camera)
    } finally {
      this.mesh.material = this.starterMaterial
      renderer.setRenderTarget(null)
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    await this.destroyCurrentRenderer()
    this.starterMaterial.dispose()
    this.planeGeometry.dispose()
    this.sphereGeometry.dispose()
  }
}
