/**
 * 画布指针拖拽、平移、节点成组移动、框选与全局窗口事件组合式函数。
 * 支持：中键/空格/抓手工具平移画布、左键拖拽节点（含多选成组移动与 Shift 切换多选）、
 * 空白区域左键框选（Shift 加选），并协调键盘 Escape / Delete / Space 与失焦清理。
 */

import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef, type Ref } from 'vue'
import type { GNode } from '../../graph'
import type { Point } from '../WirePath'
import { cardHeight, cardWidth } from './CanvasLayout'
import type { ViewportController } from './useViewport'

type PanDrag = {
  kind: 'pan'
  pointerId: number
  start: Point
  origin: Point
}

type NodesDrag = {
  kind: 'nodes'
  pointerId: number
  start: Point
  origins: Map<string, Point>
  delta: Point
  clickedId: string
  narrowOnClick: boolean
  moved: boolean
}

type MarqueeDrag = {
  kind: 'marquee'
  pointerId: number
  startLocal: Point
  currentLocal: Point
  startWorld: Point
  currentWorld: Point
  additive: boolean
  initialIds: Set<string>
  moved: boolean
}

/** 当前进行中的画布拖拽模式。 */
export type CanvasDrag = PanDrag | NodesDrag | MarqueeDrag

/** 画布拖拽状态机依赖的外部上下文与事件回调。 */
export interface CanvasDragOptions {
  surface: Ref<HTMLElement | undefined>
  viewport: ViewportController
  nodes: () => readonly GNode[]
  nodesById: ComputedRef<Map<string, GNode>>
  selectedIds: () => ReadonlySet<string>
  onSelect: (id: string) => void
  onSelectMany: (ids: readonly string[], primary?: string) => void
  onMoveMany: (updates: readonly { id: string; x: number; y: number }[]) => void
  onClearWire: () => void
  onWirePointerMove: (worldPt: Point) => void
  onWirePointerEnd: (event: PointerEvent, cancelled: boolean) => void
  onDeleteKey: (target: Element | undefined) => boolean
  onWindowBlur: () => void
}

function sameIdSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/** 管理画布平移、成组拖拽、框选以及全局指针/键盘/失焦监听。 */
export function useCanvasDrag(options: CanvasDragOptions) {
  const tool = ref<'pointer' | 'hand'>('pointer')
  const spaceDown = ref(false)
  const drag = ref<CanvasDrag>()

  /** 读取节点在当前帧的渲染世界坐标（节点拖拽过程中叠加临时位移）。 */
  function position(node: GNode): Point {
    const active = drag.value
    if (active?.kind === 'nodes') {
      const origin = active.origins.get(node.id)
      if (origin) return { x: origin.x + active.delta.x, y: origin.y + active.delta.y }
    }
    return node
  }

  /** 判断指定节点当前是否正处于拖拽移动中。 */
  function isMovingNode(id: string): boolean {
    return drag.value?.kind === 'nodes' && drag.value.origins.has(id)
  }

  /** 框选矩形的视口内联定位样式。 */
  const marqueeStyle = computed(() => {
    const active = drag.value
    if (active?.kind !== 'marquee' || !active.moved) return null
    const left = Math.min(active.startLocal.x, active.currentLocal.x)
    const top = Math.min(active.startLocal.y, active.currentLocal.y)
    const width = Math.abs(active.currentLocal.x - active.startLocal.x)
    const height = Math.abs(active.currentLocal.y - active.startLocal.y)
    return {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    }
  })

  /** 响应画布空白处或节点卡片上的 `pointerdown`，分派至平移、成组移动或框选。 */
  function beginDrag(event: PointerEvent, node?: GNode): void {
    if (event.button !== 0 && event.button !== 1) return
    const element = event.target
    if (!(element instanceof Element)) return

    // 中键可在画布任意非工具栏区域直接平移（不改变当前节点选中状态）
    if (event.button === 1) {
      if (element.closest('.canvas-tools')) return
      if (document.activeElement instanceof HTMLElement && document.activeElement !== options.surface.value) {
        document.activeElement.blur()
      }
      drag.value = {
        kind: 'pan',
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        origin: { ...options.viewport.offset.value },
      }
      options.surface.value?.setPointerCapture(event.pointerId)
      event.preventDefault()
      return
    }

    if (element.closest('button, input, textarea, select, .param-slot, .wire-hit, .canvas-tools')) return
    if (document.activeElement instanceof HTMLElement && document.activeElement !== options.surface.value) {
      document.activeElement.blur()
    }
    options.onClearWire()

    // 抓手工具或按住空格时左键平移画布
    if (tool.value === 'hand' || spaceDown.value) {
      drag.value = {
        kind: 'pan',
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        origin: { ...options.viewport.offset.value },
      }
      options.surface.value?.setPointerCapture(event.pointerId)
      event.preventDefault()
      return
    }

    const currentSelectedIds = options.selectedIds()

    // 左键点击节点或缩略图：支持 Shift 切换多选与多选成组拖动
    if (node) {
      if (event.shiftKey) {
        const next = new Set(currentSelectedIds)
        if (next.has(node.id)) {
          next.delete(node.id)
          options.onSelectMany([...next])
        } else {
          next.add(node.id)
          options.onSelectMany([...next], node.id)
        }
        event.preventDefault()
        return
      }
      const alreadyInMulti = currentSelectedIds.has(node.id) && currentSelectedIds.size > 1
      if (!alreadyInMulti) options.onSelect(node.id)
      const movingIds = alreadyInMulti ? [...currentSelectedIds] : [node.id]
      const origins = new Map<string, Point>()
      for (const id of movingIds) {
        const target = options.nodesById.value.get(id)
        if (target) origins.set(id, { x: target.x, y: target.y })
      }
      drag.value = {
        kind: 'nodes',
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        origins,
        delta: { x: 0, y: 0 },
        clickedId: node.id,
        narrowOnClick: alreadyInMulti,
        moved: false,
      }
      options.surface.value?.setPointerCapture(event.pointerId)
      event.preventDefault()
      return
    }

    // 左键拖空白画布：开启区域框选（Shift 加选）
    const startLocal = options.viewport.local({ x: event.clientX, y: event.clientY })
    const startWorld = options.viewport.world(startLocal)
    drag.value = {
      kind: 'marquee',
      pointerId: event.pointerId,
      startLocal,
      currentLocal: startLocal,
      startWorld,
      currentWorld: startWorld,
      additive: event.shiftKey,
      initialIds: new Set(currentSelectedIds),
      moved: false,
    }
    options.surface.value?.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function movePointer(event: PointerEvent): void {
    const client = { x: event.clientX, y: event.clientY }
    options.onWirePointerMove(options.viewport.world(options.viewport.local(client)))
    const active = drag.value
    if (!active || active.pointerId !== event.pointerId) return

    if (active.kind === 'pan') {
      options.viewport.offset.value = {
        x: active.origin.x + (client.x - active.start.x),
        y: active.origin.y + (client.y - active.start.y),
      }
      return
    }

    if (active.kind === 'nodes') {
      if (!active.moved && Math.hypot(client.x - active.start.x, client.y - active.start.y) >= 3) {
        active.moved = true
      }
      active.delta = {
        x: (client.x - active.start.x) / options.viewport.zoom.value,
        y: (client.y - active.start.y) / options.viewport.zoom.value,
      }
      return
    }

    // 区域框选实时高亮并更新相交节点集合
    const currentLocal = options.viewport.local(client)
    const currentWorld = options.viewport.world(currentLocal)
    active.currentLocal = currentLocal
    active.currentWorld = currentWorld
    if (!active.moved && Math.hypot(currentLocal.x - active.startLocal.x, currentLocal.y - active.startLocal.y) >= 3) {
      active.moved = true
    }
    if (!active.moved) return

    const minX = Math.min(active.startWorld.x, currentWorld.x)
    const maxX = Math.max(active.startWorld.x, currentWorld.x)
    const minY = Math.min(active.startWorld.y, currentWorld.y)
    const maxY = Math.max(active.startWorld.y, currentWorld.y)
    const next = active.additive ? new Set(active.initialIds) : new Set<string>()
    for (const node of options.nodes()) {
      const right = node.x + cardWidth(node)
      const bottom = node.y + cardHeight(node)
      if (right >= minX && node.x <= maxX && bottom >= minY && node.y <= maxY) {
        next.add(node.id)
      }
    }
    if (!sameIdSet(next, options.selectedIds())) {
      options.onSelectMany([...next])
    }
  }

  function endPointer(event: PointerEvent, cancelled = false): void {
    const active = drag.value
    if (active?.pointerId === event.pointerId) {
      if (!cancelled) {
        if (active.kind === 'nodes') {
          if (active.delta.x !== 0 || active.delta.y !== 0) {
            const updates = [...active.origins].map(([id, origin]) => ({
              id,
              x: Math.round(origin.x + active.delta.x),
              y: Math.round(origin.y + active.delta.y),
            }))
            options.onMoveMany(updates)
          } else if (!active.moved && active.narrowOnClick) {
            options.onSelect(active.clickedId)
          }
        } else if (active.kind === 'marquee' && !active.moved && !active.additive && options.selectedIds().size > 0) {
          options.onSelectMany([])
        }
      }
      drag.value = undefined
    }
    options.onWirePointerEnd(event, cancelled)
  }

  function cancelPointer(event: PointerEvent): void {
    endPointer(event, true)
  }

  function keydown(event: KeyboardEvent): void {
    const target = event.target instanceof Element ? event.target : undefined
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
    if (event.key === 'Escape') {
      options.onClearWire()
      drag.value = undefined
    }
    if (!options.surface.value?.contains(document.activeElement) && !options.surface.value?.matches(':hover')) return
    if (event.code === 'Space' && !target?.closest('button')) {
      event.preventDefault()
      spaceDown.value = true
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (options.onDeleteKey(target)) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
  }

  function keyup(event: KeyboardEvent): void {
    if (event.code === 'Space') spaceDown.value = false
  }

  function windowBlur(): void {
    spaceDown.value = false
    drag.value = undefined
    options.onWindowBlur()
  }

  onMounted(() => {
    window.addEventListener('pointermove', movePointer)
    window.addEventListener('pointerup', endPointer)
    window.addEventListener('pointercancel', cancelPointer)
    window.addEventListener('keydown', keydown, true)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', windowBlur)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', movePointer)
    window.removeEventListener('pointerup', endPointer)
    window.removeEventListener('pointercancel', cancelPointer)
    window.removeEventListener('keydown', keydown, true)
    window.removeEventListener('keyup', keyup)
    window.removeEventListener('blur', windowBlur)
  })

  return {
    tool,
    spaceDown,
    drag,
    position,
    isMovingNode,
    marqueeStyle,
    beginDrag,
  }
}
