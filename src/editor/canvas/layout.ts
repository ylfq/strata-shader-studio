import { definitionOf, inputsOf, outputsOf, type GNode } from '../../graph'
import type { Point } from '../wirePath'
import type { Port } from './connections'

// CSS 行高、卡片边界和连线锚点共用一套画布坐标。
export const headerHeight = 44
export const outputHeight = 24
export const rowHeight = 27
export const previewSize = 112
const previewGap = 12

type NodeShape = Pick<GNode, 'kind' | 'signature'>

const portsStart = (node: NodeShape) => headerHeight + outputsOf(node).length * outputHeight
export const cardHeight = (node: NodeShape) => portsStart(node) + inputsOf(node).length * rowHeight + 7
export function cardWidth(node: Pick<GNode, 'kind'>): number {
  if (node.kind === 'output') return 166
  const group = definitionOf(node.kind).group
  return group === '噪声' || group === '变换' || node.kind === 'ramp' ? 212 : 200
}

export function thumbnailPosition(node: Pick<GNode, 'kind'>, point: Point): Point {
  return {
    x: point.x + (cardWidth(node) - previewSize) / 2,
    y: point.y - previewGap - previewSize,
  }
}

export function portAnchor(node: GNode, point: Point, port: Port): Point {
  if (port.input === undefined) {
    const index = outputsOf(node).findIndex(output => output.key === port.output)
    return {
      x: point.x + cardWidth(node),
      y: point.y + headerHeight + outputHeight * (Math.max(0, index) + 0.5),
    }
  }
  const index = inputsOf(node).findIndex(input => input.key === port.input)
  return { x: point.x, y: point.y + portsStart(node) + rowHeight * (Math.max(0, index) + 0.5) }
}
