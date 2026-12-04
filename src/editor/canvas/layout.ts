import { definitionOf, outputPorts, type GNode, type Kind } from '../../graph'
import type { Point } from '../wirePath'

import type { Port } from './connections'

// CSS 行高、卡片边界和连线锚点共用一套画布坐标。
export const headerHeight = 44
export const outputHeight = 24
export const rowHeight = 27
export const previewSize = 112
const previewGap = 12
const wideKinds = new Set<Kind>([
  'marble',
  'ramp',
  'wave',
  'voronoi',
  'crackle',
  'noise',
  'perlin',
  'simplex',
  'ridged',
  'white',
])

const portsStart = (node: Pick<GNode, 'kind'>) => headerHeight + outputPorts(node.kind).length * outputHeight
export const cardHeight = (node: Pick<GNode, 'kind'>) =>
  portsStart(node) + definitionOf(node.kind).inputs.length * rowHeight + 7
export function cardWidth(node: Pick<GNode, 'kind'>): number {
  if (node.kind === 'output') return 166
  return wideKinds.has(node.kind) ? 212 : 200
}

export function thumbnailPosition(node: Pick<GNode, 'kind'>, point: Point): Point {
  return {
    x: point.x + (cardWidth(node) - previewSize) / 2,
    y: point.y - previewGap - previewSize,
  }
}

export function portAnchor(node: GNode, point: Point, port: Port): Point {
  if (port.input === undefined) {
    const index = outputPorts(node.kind).findIndex(output => output.key === port.output)
    return {
      x: point.x + cardWidth(node),
      y: point.y + headerHeight + outputHeight * (Math.max(0, index) + 0.5),
    }
  }
  const index = definitionOf(node.kind).inputs.findIndex(input => input.key === port.input)
  return { x: point.x, y: point.y + portsStart(node) + rowHeight * (Math.max(0, index) + 0.5) }
}
