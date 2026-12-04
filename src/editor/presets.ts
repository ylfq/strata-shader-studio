import { defaultGraph, makeNode, type GNode, type Graph, type Kind } from '../graph'

export const presets = [
  { id: 'amber', title: '琥珀流纹', en: 'Amber Strata', code: 'MAT—001', tint: '#d5a76b' },
  { id: 'glacier', title: '冰川晶胞', en: 'Glacial Cells', code: 'MAT—002', tint: '#9acbbb' },
  { id: 'indigo', title: '靛蓝涟漪', en: 'Indigo Tide', code: 'MAT—003', tint: '#a9a7d4' },
  { id: 'pulse', title: '流光波纹', en: 'Neon Current', code: 'MAT—004', tint: '#f6919f' },
] as const
export type PresetId = (typeof presets)[number]['id']

export function presetInfo(id: PresetId): (typeof presets)[number] {
  const preset = presets.find((p) => p.id === id)
  if (!preset) throw new Error('未知的材质预设')
  return preset
}

/** 预设使用稳定的节点 ID，每次加载都创建独立的可编辑参数。 */
function presetNode(kind: Kind, x: number, y: number): GNode {
  return { ...makeNode(kind, x, y), id: kind + '-1' }
}

function pulseGraph(): Graph {
  const clock = presetNode('time', 0, 16)
  const rate = presetNode('product', 240, 12)
  const waves = presetNode('wave', 490, 0)
  const ramp = presetNode('ramp', 158, 307)
  const output = presetNode('output', 490, 360)
  rate.params.b = 2
  Object.assign(waves.params, { scale: 3.8, angle: 24, distortion: 1.3 })
  Object.assign(ramp.params, { shadow: '#211535', mid: '#a3366c', highlight: '#ffbc92', contrast: 1.18 })
  return {
    nodes: [clock, rate, waves, ramp, output],
    edges: [
      { from: clock.id, to: rate.id, input: 'a' },
      { from: rate.id, to: waves.id, input: 'phase' },
      { from: waves.id, to: ramp.id, input: 'factor' },
      { from: ramp.id, to: output.id, input: 'surface' },
    ],
  }
}

export function presetGraph(id: PresetId): Graph {
  if (id === 'pulse') return pulseGraph()
  const graph = defaultGraph()
  if (id === 'amber') return graph

  // 静态预设沿用默认图布局，只替换纹理来源和调色板，并同步更新两端引用。
  const base = graph.nodes.find((n) => n.kind === 'marble')
  const ramp = graph.nodes.find((n) => n.kind === 'ramp')
  if (!base || !ramp) throw new Error('默认图缺少流纹或渐变节点')
  const source = presetNode(id === 'glacier' ? 'voronoi' : 'wave', base.x, base.y)
  graph.nodes[graph.nodes.indexOf(base)] = source
  for (const edge of graph.edges) {
    if (edge.to === base.id) edge.to = source.id
    if (edge.from === base.id) edge.from = source.id
  }
  Object.assign(
    ramp.params,
    id === 'glacier'
      ? { shadow: '#112b31', mid: '#3f8d89', highlight: '#ceecd1' }
      : { shadow: '#1b1a38', mid: '#5c5491', highlight: '#d2bcee' }
  )
  return graph
}
