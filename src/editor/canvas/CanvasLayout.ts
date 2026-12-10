/**
 * 画布节点卡片几何尺寸与端口锚点计算。
 * CSS 卡片行高、框选命中检测、缩略图定位与连线端点坐标统一使用此处的世界坐标常量。
 */

import { definitionOf, inputsOf, outputsOf, type GNode } from '../../graph'
import type { Point } from '../WirePath'
import type { Port } from './WireConnections'

/** 节点标题栏高度（px）。 */
export const headerHeight = 44
/** 单个输出端口行高度（px）。 */
export const outputHeight = 24
/** 单个输入端口/内联参数行高度（px）。 */
export const rowHeight = 27
/** 节点上方预览缩略图正方形边长（px）。 */
export const previewSize = 112
/** 预览缩略图底部与节点卡片顶部的垂直间距（px）。 */
const previewGap = 12

type NodeShape = Pick<GNode, 'kind' | 'signature'>

const portsStart = (node: NodeShape) => headerHeight + outputsOf(node).length * outputHeight

/** 计算节点卡片的完整世界高度（标题 + 输出行 + 输入行 + 底部留白）。 */
export const cardHeight = (node: NodeShape) => portsStart(node) + inputsOf(node).length * rowHeight + 7

/** 计算节点卡片的世界宽度。 */
export function cardWidth(node: Pick<GNode, 'kind'>): number {
  if (node.kind === 'output') return 166
  const group = definitionOf(node.kind).group
  return group === '噪声' || group === '变换' || node.kind === 'ramp' ? 212 : 200
}

/** 计算节点上方居中缩略图的左上角世界坐标。 */
export function thumbnailPosition(node: Pick<GNode, 'kind'>, point: Point): Point {
  return {
    x: point.x + (cardWidth(node) - previewSize) / 2,
    y: point.y - previewGap - previewSize,
  }
}

/** 计算节点某个输入或输出端口圆点在世界坐标系中的中心锚点。 */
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
