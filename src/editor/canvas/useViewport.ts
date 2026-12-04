import { computed, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { isPreviewEnabled, type GNode } from '../../graph'
import type { Point } from '../wirePath'
import { cardHeight, cardWidth, previewSize, thumbnailPosition } from './layout'

/** 视口坐标使用像素，节点坐标使用缩放前的画布单位。拖动期间由调用方提供临时位置。 */
export function useViewport(
  surface: Ref<HTMLElement | undefined>,
  nodes: () => readonly GNode[],
  position: (node: GNode) => Point,
) {
  const bounds = ref({ width: 0, height: 0 })
  const offset = ref<Point>({ x: 0, y: 0 })
  const zoom = ref(1)
  let observer: ResizeObserver | undefined

  function previewPosition(node: GNode): Point {
    return thumbnailPosition(node, position(node))
  }

  // 展开预览后仅平移到足以看清缩略图的位置，保持当前缩放比例。
  function revealPreview(node: GNode): void {
    const p = previewPosition(node)
    const size = previewSize * zoom.value
    const dx = p.x * zoom.value + offset.value.x
    const dy = p.y * zoom.value + offset.value.y
    offset.value = {
      x: offset.value.x + Math.max(8, Math.min(bounds.value.width - size - 8, dx)) - dx,
      y: offset.value.y + Math.max(8, Math.min(bounds.value.height - size - 8, dy)) - dy,
    }
  }
  function local(client: Point): Point {
    const rect = surface.value?.getBoundingClientRect()
    return { x: client.x - (rect?.left ?? 0), y: client.y - (rect?.top ?? 0) }
  }
  function world(pixel: Point): Point {
    return { x: (pixel.x - offset.value.x) / zoom.value, y: (pixel.y - offset.value.y) / zoom.value }
  }
  function centerPoint(): Point {
    return world({ x: bounds.value.width / 2, y: bounds.value.height / 2 })
  }
  // 缩放前后保持指针下方的世界坐标不变。
  function setZoom(next: number, pivot = { x: bounds.value.width / 2, y: bounds.value.height / 2 }) {
    const fixed = world(pivot)
    const scale = Math.min(2, Math.max(0.15, next))
    offset.value = { x: pivot.x - fixed.x * scale, y: pivot.y - fixed.y * scale }
    zoom.value = scale
  }
  const extent = computed(() => {
    const cards = nodes()
    if (!cards.length) return { x: 0, y: 0, width: 480, height: 300 }
    const x = Math.min(...cards.map(n => position(n).x))
    const y = Math.min(...cards.map(n => (isPreviewEnabled(n) ? previewPosition(n).y : position(n).y)))
    const right = Math.max(...cards.map(n => position(n).x + cardWidth(n)))
    const bottom = Math.max(...cards.map(n => position(n).y + cardHeight(n)))
    return { x, y, width: right - x, height: bottom - y }
  })
  // 向后弯曲的连线可能超出节点包围盒，适应窗口时还要计入实际曲线边界。
  function fit(): void {
    const { width, height } = bounds.value
    if (!width || !height) return
    const cards = extent.value
    let left = cards.x,
      top = cards.y
    let right = cards.x + cards.width,
      bottom = cards.y + cards.height
    surface.value?.querySelectorAll<SVGPathElement>('.wire-visible').forEach(path => {
      const wire = path.getBBox()
      left = Math.min(left, wire.x)
      top = Math.min(top, wire.y)
      right = Math.max(right, wire.x + wire.width)
      bottom = Math.max(bottom, wire.y + wire.height)
    })
    const graphWidth = right - left
    const graphHeight = bottom - top
    const marginX = width < 550 ? 16 : 33
    const usableHeight = Math.max(110, height - 75)
    const scale = Math.max(0.15, Math.min(1.12, (width - 2 * marginX) / graphWidth, (usableHeight - 32) / graphHeight))
    zoom.value = Math.abs(1 - scale) < 0.07 ? Math.min(1, scale) : scale
    offset.value = {
      x: (width - graphWidth * zoom.value) / 2 - left * zoom.value,
      y: (usableHeight - graphHeight * zoom.value) / 2 - top * zoom.value + 12,
    }
  }
  function wheel(event: WheelEvent): void {
    event.preventDefault()
    if (event.shiftKey) {
      offset.value = { x: offset.value.x - event.deltaY, y: offset.value.y - event.deltaX }
      return
    }
    setZoom(
      zoom.value * Math.exp(-Math.max(-180, Math.min(180, event.deltaY)) * 0.0018),
      local({ x: event.clientX, y: event.clientY }),
    )
  }

  onMounted(() => {
    if (surface.value) {
      observer = new ResizeObserver(entries => {
        const rect = entries[0]?.contentRect
        if (!rect?.width || !rect.height) return
        bounds.value = { width: rect.width, height: rect.height }
        fit()
      })
      observer.observe(surface.value)
    }
  })
  onBeforeUnmount(() => observer?.disconnect())

  return { bounds, offset, zoom, local, world, centerPoint, setZoom, fit, wheel, previewPosition, revealPreview }
}
