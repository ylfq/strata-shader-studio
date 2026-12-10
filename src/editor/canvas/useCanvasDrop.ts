/**
 * 画布节点拖放（HTML5 Drag & Drop）组合式函数。
 * 在从节点库拖入画布期间实时计算节点幽灵落点卡片的尺寸、颜色与坐标，释放后派发添加节点事件。
 */

import { ref, watch, type Ref } from 'vue'
import { definitionOf, nodeLabel, type Kind } from '../../graph'
import {
  draggedNode,
  endNodeDrag,
  hasDraggedNode,
  readDraggedNode,
  type DraggedNode,
} from '../NodeDragTransfer'
import type { Point } from '../WirePath'
import { cardHeight, cardWidth, headerHeight } from './CanvasLayout'

/** 画布中实时跟随指针的投放幽灵卡片数据。 */
export interface DropPreview {
  kind: Kind | null
  x: number
  y: number
  width: number
  height: number
  label: string
  color: string
}

/** 封装节点库的拖入预览与画布落点提交逻辑。 */
export function useCanvasDrop(options: {
  surface: Ref<HTMLElement | undefined>
  local: (client: Point) => Point
  world: (pixel: Point) => Point
  onDropNode: (kind: Kind, x: number, y: number, signature?: string) => void
}) {
  const dropPreview = ref<DropPreview>()

  function computeDropTarget(event: DragEvent, dragged: DraggedNode | null): DropPreview {
    const pt = options.world(options.local({ x: event.clientX, y: event.clientY }))
    const width = dragged ? cardWidth(dragged) : 200
    const height = dragged ? cardHeight(dragged) : 120
    const def = dragged ? definitionOf(dragged.kind) : undefined
    return {
      kind: dragged?.kind ?? null,
      x: Math.round(pt.x - width / 2),
      y: Math.round(pt.y - headerHeight / 2),
      width,
      height,
      label: dragged ? nodeLabel(dragged) : '放置节点',
      color: def?.color ?? '#8ed9bf',
    }
  }

  function onDragOver(event: DragEvent): void {
    if (!hasDraggedNode(event)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    dropPreview.value = computeDropTarget(event, draggedNode.value)
  }

  function onDragLeave(event: DragEvent): void {
    if (event.relatedTarget instanceof Node && options.surface.value?.contains(event.relatedTarget)) return
    dropPreview.value = undefined
  }

  function onDrop(event: DragEvent): void {
    if (!hasDraggedNode(event)) return
    event.preventDefault()
    const dragged = readDraggedNode(event)
    const target = computeDropTarget(event, dragged)
    dropPreview.value = undefined
    endNodeDrag()
    if (!dragged) return
    options.surface.value?.focus({ preventScroll: true })
    options.onDropNode(dragged.kind, target.x, target.y, dragged.signature)
  }

  function clearPreview(): void {
    dropPreview.value = undefined
  }

  watch(draggedNode, next => {
    if (!next) dropPreview.value = undefined
  })

  return { dropPreview, onDragOver, onDragLeave, onDrop, clearPreview }
}
