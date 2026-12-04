import { outputTypeOf, type Edge, type GNode, type PortType } from '../../graph'
import { portTypeOf, wireColors } from '../portTypes'
import { wirePath, type Point } from '../wirePath'

/** 输入由节点和参数键定位，输出由节点和可选的分量键定位。 */
export type Port =
  | { id: string; input: string; output?: never }
  | { id: string; input?: never; output: string | undefined }

interface Source {
  node: GNode
  output: string | undefined
}
export type InputSources = Map<string, Map<string, Source>>

interface Connections {
  inputs: InputSources
  outputs: Map<string, Set<string | undefined>>
}

/** 输入至多连接一个来源，输出可以被多个节点共用。两侧都要保留拆分端口的分量键。 */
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

export function samePort(a: Port | undefined, b: Port): boolean {
  return a?.id === b.id && a.input === b.input && a.output === b.output
}
export function sameEdge(a: Edge | undefined, b: Edge): boolean {
  return a?.from === b.from && a.output === b.output && a.to === b.to && a.input === b.input
}
export function touches(port: Port | undefined, edge: Edge | undefined): boolean {
  if (!port || !edge) return false
  return port.input === undefined
    ? port.id === edge.from && port.output === edge.output
    : port.id === edge.to && port.input === edge.input
}

interface CanvasWire {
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

/** 由当前端口类型和拖动中的锚点生成 SVG 路径及渐变，文档只保存端口标识。 */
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
    // 端点重合时曲线仍向两侧弯曲，给渐变轴留出宽度才能显示两端颜色。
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
