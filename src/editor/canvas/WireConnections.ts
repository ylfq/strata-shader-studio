/**
 * 画布连线索引、端口相等性判定与 SVG 路径/渐变描述构建器。
 * 文档只保存端口标识，画布渲染阶段由此模块动态计算所有贝塞尔路径与跨类型线性渐变。
 */

import { outputTypeOf, type Edge, type GNode, type PortType } from '../../graph'
import { portTypeOf, wireColors } from '../PortTypes'
import { wirePath, type Point } from '../WirePath'

/** 端口寻址标识：输入由 `(id, input)` 定位，输出由 `(id, output?)` 定位。 */
export type Port =
  | { id: string; input: string; output?: never }
  | { id: string; input?: never; output: string | undefined }

/** 单个已连接输入端口的上游来源记录。 */
interface Source {
  node: GNode
  output: string | undefined
}

/** 按目标节点 ID → 输入端口键建立的上游来源索引。 */
type InputSources = Map<string, Map<string, Source>>

/** 画布连接双向查找索引。 */
export interface Connections {
  inputs: InputSources
  outputs: Map<string, Set<string | undefined>>
}

/** 单条渲染用连线的完整 SVG 几何与着色信息。 */
export interface CanvasWire {
  edge: Edge
  sourceType: PortType
  targetType: PortType
  colors: ReturnType<typeof wireColors>
  gradientId: string | undefined
  x1: number
  y1: number
  x2: number
  y2: number
  d: string
  stroke: string
}

/** 构建双向连接索引（输入至多连接一个来源，输出可扇出至多个节点，两侧均保留分量输出键）。 */
export function indexConnections(edges: readonly Edge[], nodes: ReadonlyMap<string, GNode>): Connections {
  const inputs: InputSources = new Map()
  const outputs: Connections['outputs'] = new Map()
  for (const edge of edges) {
    const node = nodes.get(edge.from)
    if (!node) continue
    const sources = inputs.get(edge.to) ?? new Map<string, Source>()
    sources.set(edge.input, { node, output: edge.output })
    inputs.set(edge.to, sources)

    const sockets = outputs.get(edge.from) ?? new Set<string | undefined>()
    sockets.add(edge.output)
    outputs.set(edge.from, sockets)
  }
  return { inputs, outputs }
}

/** 判断两个端口寻址对象是否指向同一端口。 */
export function samePort(a: Port | undefined, b: Port): boolean {
  return a?.id === b.id && a.input === b.input && a.output === b.output
}

/** 判断两条连线是否具有完全相同的起止端口。 */
export function sameEdge(a: Edge | undefined, b: Edge): boolean {
  return a?.from === b.from && a.output === b.output && a.to === b.to && a.input === b.input
}

/** 判断指定端口是否为某条连线的起点或终点。 */
export function touches(port: Port | undefined, edge: Edge | undefined): boolean {
  if (!port || !edge) return false
  return port.input === undefined
    ? port.id === edge.from && port.output === edge.output
    : port.id === edge.to && port.input === edge.input
}

/** 根据当前端口具体类型与实时锚点位置生成所有连线的 SVG 路径和渐变定义。 */
export function describeWires(
  edges: readonly Edge[],
  nodes: ReadonlyMap<string, GNode>,
  anchor: (port: Port) => Point,
  gradientPrefix: string,
): CanvasWire[] {
  const wires: CanvasWire[] = []
  for (const [index, edge] of edges.entries()) {
    const sourceType = outputTypeOf(nodes.get(edge.from), edge.output)
    const targetType = portTypeOf(nodes.get(edge.to), edge.input)
    if (!sourceType || !targetType) continue
    const start = anchor({ id: edge.from, output: edge.output })
    const end = anchor({ id: edge.to, input: edge.input })
    const colors = wireColors(sourceType, targetType)
    const gradientId = colors.mixed ? `${gradientPrefix}-${index}` : undefined
    // 端点重合时曲线仍向两侧弯曲，需给渐变轴留出非零宽度才能显示两端颜色
    const coincident = start.x === end.x && start.y === end.y
    wires.push({
      edge,
      sourceType,
      targetType,
      colors,
      gradientId,
      x1: start.x + (coincident ? 1 : 0),
      y1: start.y,
      x2: end.x - (coincident ? 1 : 0),
      y2: end.y,
      d: wirePath(start, end),
      stroke: gradientId ? `url(#${gradientId})` : colors.start,
    })
  }
  return wires
}
