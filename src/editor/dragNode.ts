import { ref } from 'vue'
import { isKind, type Kind } from '../graph'

export const DRAG_NODE_MIME = 'application/x-strata-node'
const TEXT_PREFIX = 'strata-node:'

/** 记录当前正从节点库拖拽的节点类型，用于在画布上实时预览落点尺寸与名称。 */
export const draggedNodeKind = ref<Kind | null>(null)

export function startNodeDrag(event: DragEvent, kind: Kind): void {
  draggedNodeKind.value = kind
  const dt = event.dataTransfer
  if (!dt) return
  dt.effectAllowed = 'copy'
  dt.setData(DRAG_NODE_MIME, kind)
  dt.setData('text/plain', TEXT_PREFIX + kind)
}

export function endNodeDrag(): void {
  draggedNodeKind.value = null
}

export function hasDraggedNode(event: DragEvent): boolean {
  if (draggedNodeKind.value) return true
  const types = event.dataTransfer?.types
  return types ? types.includes(DRAG_NODE_MIME) : false
}

export function readDraggedNode(event: DragEvent): Kind | null {
  const dt = event.dataTransfer
  const custom = dt?.getData(DRAG_NODE_MIME)
  if (custom && isKind(custom)) return custom
  const plain = dt?.getData('text/plain')
  if (plain?.startsWith(TEXT_PREFIX)) {
    const candidate = plain.slice(TEXT_PREFIX.length)
    if (isKind(candidate)) return candidate
  }
  return draggedNodeKind.value
}
