/**
 * 画布节点缩略图 WebGPU 表面绑定组合式函数。
 * 将开启预览的节点 `<canvas>` 注册到全局 `GPUService`，按视口边界实时裁剪不可见缩略图，
 * 并在缩放稳定 150ms 或设备像素比变化后自适应更新物理像素边长。
 */

import {
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComponentPublicInstance,
  type ComputedRef,
  type Ref,
} from 'vue'
import type { GNode, Graph } from '../../graph'
import { gpuServiceKey } from '../../gpu'
import type { Point } from '../WirePath'
import { previewSize } from './CanvasLayout'

function computePixelSize(zoom: number): number {
  const dpr = window.devicePixelRatio || 1
  return Math.max(64, Math.min(320, Math.round(previewSize * zoom * dpr)))
}

/** 管理画布内所有节点缩略图画布的挂载、视口裁剪与读数透传。 */
export function useGPUThumbnails(
  props: Readonly<{ graph: Graph }>,
  nodesById: ComputedRef<Map<string, GNode>>,
  viewport: {
    bounds: Ref<{ width: number; height: number }>
    offset: Ref<Point>
    zoom: Ref<number>
    previewPosition: (node: GNode) => Point
  },
) {
  const gpu = inject(gpuServiceKey)
  if (!gpu) throw new Error('缺少 GPUService 上下文')

  const canvases = new Map<string, HTMLCanvasElement>()
  const settledPixelSize = ref(computePixelSize(viewport.zoom.value))
  let zoomTimer = 0
  let dprMedia: MediaQueryList | null = null

  function isVisible(nodeId: string): boolean {
    const node = nodesById.value.get(nodeId)
    if (!node) return false
    const { width, height } = viewport.bounds.value
    if (width <= 0 || height <= 0) return true
    const pos = viewport.previewPosition(node)
    const scale = viewport.zoom.value
    const size = previewSize * scale
    const left = pos.x * scale + viewport.offset.value.x
    const top = pos.y * scale + viewport.offset.value.y
    const margin = 32
    return left + size >= -margin && top + size >= -margin && left <= width + margin && top <= height + margin
  }

  function syncAllThumbnails(): void {
    const size = settledPixelSize.value
    for (const id of canvases.keys()) {
      gpu!.updateThumbnailState(id, size, isVisible(id))
    }
  }

  /** Vue 模板 ref 回调：挂载或卸载节点缩略图 `<canvas>`。 */
  function bindCanvas(id: string, el: Element | ComponentPublicInstance | null): void {
    if (el instanceof HTMLCanvasElement) {
      const prev = canvases.get(id)
      if (prev === el) return
      canvases.set(id, el)
      gpu!.attachThumbnail(id, el, settledPixelSize.value, isVisible(id))
    } else {
      const prev = canvases.get(id)
      if (!prev) return
      canvases.delete(id)
      gpu!.detachThumbnail(id, prev)
    }
  }

  function watchDpr(): void {
    dprMedia?.removeEventListener('change', handleDprChange)
    dprMedia = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    dprMedia.addEventListener('change', handleDprChange)
  }

  function handleDprChange(): void {
    watchDpr()
    settledPixelSize.value = computePixelSize(viewport.zoom.value)
    syncAllThumbnails()
  }

  watch(
    () => viewport.zoom.value,
    nextZoom => {
      syncAllThumbnails()
      window.clearTimeout(zoomTimer)
      zoomTimer = window.setTimeout(() => {
        zoomTimer = 0
        const nextSize = computePixelSize(nextZoom)
        if (settledPixelSize.value !== nextSize) {
          settledPixelSize.value = nextSize
          syncAllThumbnails()
        }
      }, 150)
    },
  )

  watch(
    [() => viewport.offset.value, () => viewport.bounds.value, () => props.graph.nodes],
    () => {
      // 清理已从图中移除但尚未触发卸载回调的残留画布引用
      for (const [id, canvas] of canvases) {
        if (!nodesById.value.has(id)) {
          canvases.delete(id)
          gpu.detachThumbnail(id, canvas)
        }
      }
      syncAllThumbnails()
    },
    { flush: 'post' },
  )

  onMounted(() => {
    settledPixelSize.value = computePixelSize(viewport.zoom.value)
    watchDpr()
    syncAllThumbnails()
  })

  onBeforeUnmount(() => {
    window.clearTimeout(zoomTimer)
    dprMedia?.removeEventListener('change', handleDprChange)
    for (const [id, canvas] of canvases) {
      gpu.detachThumbnail(id, canvas)
    }
    canvases.clear()
  })

  return {
    readouts: gpu.readoutKernel.values,
    portReadouts: gpu.readoutKernel.portValues,
    readoutNodes: gpu.readoutNodes,
    spatialNodes: gpu.spatialNodes,
    compilingNodes: gpu.compilingNodes,
    bindCanvas,
  }
}
