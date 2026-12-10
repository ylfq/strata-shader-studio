import { ref } from 'vue'
import { hasSignature, isKind, type Kind } from '../graph'

export const DRAG_NODE_MIME = 'application/x-strata-node'
const TEXT_PREFIX = 'strata-node:'

export interface DraggedNode {
  kind: Kind
  signature?: string
}

/** 记录当前正从节点库拖拽的节点类型与签名，用于在画布上实时预览落点尺寸与名称。 */
export const draggedNode = ref<DraggedNode | null>(null)

function encodeDrag(payload: DraggedNode): string {
  return payload.signature ? `${payload.kind}@${payload.signature}` : payload.kind
}

function decodeDrag(raw: string): DraggedNode | null {
  const sep = raw.indexOf('@')
  const kind = sep >= 0 ? raw.slice(0, sep) : raw
  const signature = sep >= 0 ? raw.slice(sep + 1) : undefined
  if (!isKind(kind)) return null
  if (signature !== undefined && !hasSignature(kind, signature)) return { kind }
  return signature ? { kind, signature } : { kind }
}

export function startNodeDrag(event: DragEvent, kind: Kind, signature?: string): void {
  const payload: DraggedNode = signature ? { kind, signature } : { kind }
  draggedNode.value = payload
  const dt = event.dataTransfer
  if (!dt) return
  const encoded = encodeDrag(payload)
  dt.effectAllowed = 'copy'
  dt.setData(DRAG_NODE_MIME, encoded)
  dt.setData('text/plain', TEXT_PREFIX + encoded)
}

export function endNodeDrag(): void {
  draggedNode.value = null
}

export function hasDraggedNode(event: DragEvent): boolean {
  if (draggedNode.value) return true
  const types = event.dataTransfer?.types
  return types ? types.includes(DRAG_NODE_MIME) : false
}

export function readDraggedNode(event: DragEvent): DraggedNode | null {
  const dt = event.dataTransfer
  const custom = dt?.getData(DRAG_NODE_MIME)
  if (custom) {
    const parsed = decodeDrag(custom)
    if (parsed) return parsed
  }
  const plain = dt?.getData('text/plain')
  if (plain?.startsWith(TEXT_PREFIX)) {
    const parsed = decodeDrag(plain.slice(TEXT_PREFIX.length))
    if (parsed) return parsed
  }
  return draggedNode.value
}
