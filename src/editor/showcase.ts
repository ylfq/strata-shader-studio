import {
  defaultGraph,
  makeNode,
  type Edge,
  type GNode,
  type Graph,
  type Kind,
  type Params,
} from '../graph'

export type ShowcaseCategoryId = 'all' | 'dynamic' | 'fluid' | 'optical' | 'classic'

export interface ShowcaseCategory {
  id: ShowcaseCategoryId
  label: string
  en: string
}

export const showcaseCategories: readonly ShowcaseCategory[] = [
  { id: 'all', label: '全部案例', en: 'ALL' },
  { id: 'dynamic', label: '动态特效', en: 'ANIMATED' },
  { id: 'fluid', label: '流体与噪声', en: 'FLUID & NOISE' },
  { id: 'optical', label: '极坐标与光影', en: 'POLAR & OPTICS' },
  { id: 'classic', label: '经典材质', en: 'CLASSIC' },
] as const

export interface ShowcaseCase {
  readonly id: ShowcaseId
  readonly code: string
  readonly title: string
  readonly en: string
  readonly category: Exclude<ShowcaseCategoryId, 'all' | 'dynamic'>
  readonly animated: boolean
  readonly tint: string
  readonly description: string
  readonly tags: readonly string[]
  readonly build: () => Graph
}

interface NodeOptions {
  signature?: string
  params?: Params
  id?: string
  preview?: boolean
}

/** 案例图构造器：提供稳定节点 ID、整洁网格坐标和类型安全参数覆盖。 */
class GraphBuilder {
  private readonly nodes: GNode[] = []
  private readonly edges: Edge[] = []
  private readonly counts = new Map<string, number>()

  node(kind: Kind, col: number, row: number, options?: NodeOptions): string {
    const seq = (this.counts.get(kind) ?? 0) + 1
    this.counts.set(kind, seq)
    const id = options?.id ?? `${kind}-${seq}`
    const x = Math.round(col * 270)
    const y = Math.round(row * 220)
    const base = makeNode(kind, x, y, options?.signature)
    this.nodes.push({
      ...base,
      id,
      params: { ...base.params, ...options?.params },
      ...(options?.preview !== undefined ? { preview: options.preview } : {}),
    })
    return id
  }

  link(from: string, to: string, input: string, output?: string): void {
    this.edges.push(output !== undefined ? { from, output, to, input } : { from, to, input })
  }

  build(): Graph {
    return { nodes: this.nodes, edges: this.edges }
  }
}

function presetNode(kind: Kind, x: number, y: number, overrides?: Params): GNode {
  const node = makeNode(kind, x, y)
  return { ...node, id: kind + '-1', params: { ...node.params, ...overrides } }
}

// ── 动态炫酷案例 ───────────────────────────────────────────────────────────────

/** 01 极光域扭曲：双层 3D 单纯形域扭曲驱动 3D 柏林脊状极光帷幕。 */
function auroraWarpGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const scale = g.node('product', 1, 0, { signature: 'uv', params: { b: [3.2, 2.3] } })
  const uvSplit = g.node('split', 2, 0)
  const clock = g.node('time', 1, 1.4, { params: { speed: 0.24 } })

  const coord1 = g.node('combine', 3, 0, { signature: 'color' })
  const coord2 = g.node('add', 4, 1.1, { signature: 'color', params: { b: [3.7, 1.9, 0.55] } })
  const warpX = g.node('simplexNoise', 4, 0, { signature: 'color', params: { seed: 11 } })
  const warpY = g.node('simplexNoise', 5, 1.1, { signature: 'color', params: { seed: 29 } })

  const warpVec = g.node('combine', 6, 0.5)
  const warpDelta = g.node('wgsl.fma', 7, 0.5, { signature: 'uv', params: { b: [1.85, 1.85], c: [-0.925, -0.925] } })
  const warpedUV = g.node('add', 8, 0.1, { signature: 'uv' })
  const warpedSplit = g.node('split', 9, 0.1)
  const warpedCoord = g.node('combine', 10, 0.3, { signature: 'color' })

  const flow = g.node('perlinNoise', 11, 0.3, { signature: 'color', params: { seed: 7 } })
  const centered = g.node('wgsl.fma', 12, -0.2, { params: { b: 2, c: -1 } })
  const ridgeAbs = g.node('abs', 13, -0.2)
  const ridgeInv = g.node('subtract', 14, -0.2, { params: { a: 1 } })
  const ridgeGlow = g.node('wgsl.pow', 15, -0.2, { params: { b: 2.3 } })

  const rampTeal = g.node('ramp', 16, -0.35, {
    params: { shadow: '#040914', mid: '#0d7e73', highlight: '#82ffe2', contrast: 1.3 },
  })
  const rampViolet = g.node('ramp', 16, 0.85, {
    params: { shadow: '#09061c', mid: '#5d2ca8', highlight: '#ff70d9', contrast: 1.35 },
  })
  const blendFactor = g.node('wgsl.smoothstep', 15, 1.45, { params: { a: 0.28, b: 0.78 } })
  const finalMix = g.node('mix', 17, 0.25)
  const output = g.node('output', 18, 0.25)

  g.link(uv, scale, 'a')
  g.link(scale, uvSplit, 'a')
  g.link(uvSplit, coord1, 'a', 'x')
  g.link(uvSplit, coord1, 'b', 'y')
  g.link(clock, coord1, 'c')

  g.link(coord1, warpX, 'coord')
  g.link(coord1, coord2, 'a')
  g.link(coord2, warpY, 'coord')

  g.link(warpX, warpVec, 'a')
  g.link(warpY, warpVec, 'b')
  g.link(warpVec, warpDelta, 'a')
  g.link(scale, warpedUV, 'a')
  g.link(warpDelta, warpedUV, 'b')
  g.link(warpedUV, warpedSplit, 'a')
  g.link(warpedSplit, warpedCoord, 'a', 'x')
  g.link(warpedSplit, warpedCoord, 'b', 'y')
  g.link(clock, warpedCoord, 'c')

  g.link(warpedCoord, flow, 'coord')
  g.link(flow, centered, 'a')
  g.link(centered, ridgeAbs, 'a')
  g.link(ridgeAbs, ridgeInv, 'b')
  g.link(ridgeInv, ridgeGlow, 'a')

  g.link(ridgeGlow, rampTeal, 'factor')
  g.link(flow, rampViolet, 'factor')
  g.link(warpY, blendFactor, 'c')

  g.link(rampTeal, finalMix, 'a')
  g.link(rampViolet, finalMix, 'b')
  g.link(blendFactor, finalMix, 'factor')
  g.link(finalMix, output, 'surface')

  return g.build()
}

/** 02 星云漩涡：无缝极坐标对数旋臂 + 3D 单纯形湍流 + 炽热吸积盘环。 */
function chromaticVortexGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const centered = g.node('subtract', 1, 0, { signature: 'uv', params: { b: [0.5, 0.5] } })
  const radius = g.node('wgsl.length', 2, -0.5, { signature: 'uv->scalar' })
  const xy = g.node('split', 2, 0.6)
  const angle = g.node('wgsl.atan2', 3, 0.6)
  const clock = g.node('time', 2, 1.8, { params: { speed: 0.9 } })

  // 螺旋扭转角：theta + 2.4 / (r + 0.22) - t * 0.9
  const rBias = g.node('add', 3, -0.6, { params: { b: 0.22 } })
  const twistBase = g.node('divide', 4, -0.6, { params: { a: 2.4 } })
  const twistSpin = g.node('subtract', 5, -0.2)
  const swirlAngle = g.node('add', 6, 0.1)

  // 转回无缝二维笛卡尔坐标供 3D 单纯形采样
  const rScale = g.node('product', 6, -1.0, { params: { b: 4.8 } })
  const cosA = g.node('cos', 7, -0.4)
  const sinA = g.node('sin', 7, 0.5)
  const sx = g.node('product', 8, -0.5)
  const sy = g.node('product', 8, 0.4)
  const tSlow = g.node('product', 8, 1.3, { params: { b: 0.35 } })
  const coord3 = g.node('combine', 9, 0.1, { signature: 'color' })
  const nebula = g.node('simplexNoise', 10, 0.1, { signature: 'color', params: { seed: 14 } })

  // 三旋臂能量波：0.5 + 0.5 * sin(swirlAngle * 3 + nebula * 3.4)
  const armPhase = g.node('wgsl.fma', 11, 0.85, { params: { b: 3 } })
  const nebPhase = g.node('product', 11, -0.2, { params: { b: 3.4 } })
  const armSum = g.node('add', 12, 0.4)
  const armSin = g.node('sin', 13, 0.4)
  const armWave = g.node('wgsl.fma', 14, 0.4, { params: { b: 0.5, c: 0.5 } })

  // 事件视界遮罩与炽热吸积环：exp(-|r - 0.165| * 16)
  const horizonMask = g.node('wgsl.smoothstep', 11, -1.25, { params: { a: 0.06, b: 0.15 } })
  const ringDelta = g.node('subtract', 10, -2.0, { params: { b: 0.165 } })
  const ringAbs = g.node('abs', 11, -2.0)
  const ringDecay = g.node('product', 12, -2.0, { params: { b: -16 } })
  const ringGlow = g.node('wgsl.exp', 13, -2.0)
  const radialFade = g.node('wgsl.fma', 12, -1.1, { params: { b: -1.15, c: 1.12 } })

  // 合成光强并叠合星云金紫与电光青双色带
  const rawField = g.node('wgsl.mix', 15, 0.2, { params: { c: 0.46 } })
  const maskedField = g.node('product', 16, -0.3)
  const fadedField = g.node('product', 17, -0.3)
  const ringBoost = g.node('product', 16, -1.4, { params: { b: 0.92 } })
  const energySum = g.node('add', 18, -0.5)
  const energy = g.node('wgsl.saturate', 19, -0.5)

  const rampGold = g.node('ramp', 20, -0.8, {
    params: { shadow: '#05040e', mid: '#802bb8', highlight: '#ffd16e', contrast: 1.32 },
  })
  const rampCyan = g.node('ramp', 20, 0.45, {
    params: { shadow: '#050918', mid: '#0b7ea8', highlight: '#85f8ff', contrast: 1.25 },
  })
  const tintFactor = g.node('product', 19, 0.75)
  const finalMix = g.node('mix', 21, -0.1)
  const output = g.node('output', 22, -0.1)

  g.link(uv, centered, 'a')
  g.link(centered, radius, 'a')
  g.link(centered, xy, 'a')
  g.link(xy, angle, 'a', 'y')
  g.link(xy, angle, 'b', 'x')

  g.link(radius, rBias, 'a')
  g.link(rBias, twistBase, 'b')
  g.link(twistBase, twistSpin, 'a')
  g.link(clock, twistSpin, 'b')
  g.link(angle, swirlAngle, 'a')
  g.link(twistSpin, swirlAngle, 'b')

  g.link(radius, rScale, 'a')
  g.link(swirlAngle, cosA, 'a')
  g.link(swirlAngle, sinA, 'a')
  g.link(cosA, sx, 'a')
  g.link(rScale, sx, 'b')
  g.link(sinA, sy, 'a')
  g.link(rScale, sy, 'b')
  g.link(clock, tSlow, 'a')
  g.link(sx, coord3, 'a')
  g.link(sy, coord3, 'b')
  g.link(tSlow, coord3, 'c')
  g.link(coord3, nebula, 'coord')

  g.link(swirlAngle, armPhase, 'a')
  g.link(nebula, nebPhase, 'a')
  g.link(armPhase, armSum, 'a')
  g.link(nebPhase, armSum, 'b')
  g.link(armSum, armSin, 'a')
  g.link(armSin, armWave, 'a')

  g.link(radius, horizonMask, 'c')
  g.link(radius, ringDelta, 'a')
  g.link(ringDelta, ringAbs, 'a')
  g.link(ringAbs, ringDecay, 'a')
  g.link(ringDecay, ringGlow, 'a')
  g.link(radius, radialFade, 'a')

  g.link(nebula, rawField, 'a')
  g.link(armWave, rawField, 'b')
  g.link(rawField, maskedField, 'a')
  g.link(horizonMask, maskedField, 'b')
  g.link(maskedField, fadedField, 'a')
  g.link(radialFade, fadedField, 'b')
  g.link(ringGlow, ringBoost, 'a')
  g.link(fadedField, energySum, 'a')
  g.link(ringBoost, energySum, 'b')
  g.link(energySum, energy, 'a')

  g.link(energy, rampGold, 'factor')
  g.link(energy, rampCyan, 'factor')
  g.link(nebula, tintFactor, 'a')
  g.link(armWave, tintFactor, 'b')
  g.link(rampGold, finalMix, 'a')
  g.link(rampCyan, finalMix, 'b')
  g.link(tintFactor, finalMix, 'factor')
  g.link(finalMix, output, 'surface')

  return g.build()
}

/** 03 熔岩裂晶：3D 单纯形扰动 3D 细胞噪声，在黑曜石裂隙中涌动炽热岩浆脉冲。 */
function moltenCausticsGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const scale = g.node('product', 1, 0, { signature: 'uv', params: { b: [5.2, 5.2] } })
  const uvSplit = g.node('split', 2, 0)
  const clock = g.node('time', 1, 1.5, { params: { speed: 0.42 } })

  // 低频 3D 扰动让裂纹呈现有机熔岩断层感
  const lowScale = g.node('product', 2, 1.0, { signature: 'uv', params: { b: [2.3, 2.3] } })
  const lowSplit = g.node('split', 3, 1.0)
  const tWarp = g.node('product', 3, 2.0, { params: { b: 0.55 } })
  const warpCoord = g.node('combine', 4, 1.1, { signature: 'color' })
  const organic = g.node('simplexNoise', 5, 1.1, { signature: 'color', params: { seed: 4 } })

  const warpAmt = g.node('wgsl.fma', 6, 1.1, { params: { b: 1.45, c: -0.725 } })
  const warpedX = g.node('add', 7, -0.2)
  const warpedY = g.node('add', 7, 0.7)
  const vorCoord = g.node('combine', 8, 0.25, { signature: 'color' })
  const voronoi = g.node('voronoiNoise', 9, 0.25, { signature: 'color', params: { jitter: 0.92, seed: 1 } })

  // 晶胞裂隙距离 F2 - F1 -> 平滑炽热熔缝
  const edge = g.node('subtract', 10, -0.3)
  const crackMask = g.node('wgsl.smoothstep', 11, -0.3, { params: { a: 0, b: 0.19 } })
  const crack = g.node('subtract', 12, -0.3, { params: { a: 1 } })

  // 每个晶胞独立热脉动
  const tPulse = g.node('product', 10, 1.35, { params: { b: 4.5 } })
  const cellPhase = g.node('wgsl.fma', 11, 1.0, { params: { b: 6.283 } })
  const pulseSin = g.node('sin', 12, 1.0)
  const pulseAmp = g.node('wgsl.fma', 13, 1.0, { params: { b: 0.22, c: 0.82 } })
  const glowingCrack = g.node('product', 14, 0.15)

  // 玄武岩暗部余烬纹理
  const ember = g.node('wgsl.fma', 13, -1.2, { params: { b: -0.18, c: 0.2 } })
  const heatRaw = g.node('add', 15, -0.2)
  const heat = g.node('wgsl.saturate', 16, -0.2)

  const magmaRamp = g.node('ramp', 17, -0.2, {
    params: { shadow: '#0d090f', mid: '#e0360f', highlight: '#fff5b0', contrast: 1.38 },
  })
  const output = g.node('output', 18, -0.2)

  g.link(uv, scale, 'a')
  g.link(scale, uvSplit, 'a')

  g.link(uv, lowScale, 'a')
  g.link(lowScale, lowSplit, 'a')
  g.link(clock, tWarp, 'a')
  g.link(lowSplit, warpCoord, 'a', 'x')
  g.link(lowSplit, warpCoord, 'b', 'y')
  g.link(tWarp, warpCoord, 'c')
  g.link(warpCoord, organic, 'coord')

  g.link(organic, warpAmt, 'a')
  g.link(uvSplit, warpedX, 'a', 'x')
  g.link(warpAmt, warpedX, 'b')
  g.link(uvSplit, warpedY, 'a', 'y')
  g.link(warpAmt, warpedY, 'b')
  g.link(warpedX, vorCoord, 'a')
  g.link(warpedY, vorCoord, 'b')
  g.link(clock, vorCoord, 'c')
  g.link(vorCoord, voronoi, 'coord')

  g.link(voronoi, edge, 'a', 'f2')
  g.link(voronoi, edge, 'b', 'f1')
  g.link(edge, crackMask, 'c')
  g.link(crackMask, crack, 'b')

  g.link(clock, tPulse, 'a')
  g.link(voronoi, cellPhase, 'a', 'cell')
  g.link(tPulse, cellPhase, 'c')
  g.link(cellPhase, pulseSin, 'a')
  g.link(pulseSin, pulseAmp, 'a')
  g.link(crack, glowingCrack, 'a')
  g.link(pulseAmp, glowingCrack, 'b')

  g.link(voronoi, ember, 'a', 'f1')
  g.link(glowingCrack, heatRaw, 'a')
  g.link(ember, heatRaw, 'b')
  g.link(heatRaw, heat, 'a')
  g.link(heat, magmaRamp, 'factor')
  g.link(magmaRamp, output, 'surface')

  return g.build()
}

/** 04 虹彩液态膜：多层 3D 噪声扭曲 + 解析余弦薄膜干涉全光谱。 */
function iridescentSilkGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const scale = g.node('product', 1, 0, { signature: 'uv', params: { b: [2.6, 2.6] } })
  const uvSplit = g.node('split', 2, 0)
  const clock = g.node('time', 1, 1.4, { params: { speed: 0.34 } })

  // 第一层 3D 单纯形
  const c1 = g.node('combine', 3, 0, { signature: 'color' })
  const n1 = g.node('simplexNoise', 4, 0, { signature: 'color', params: { seed: 3 } })

  // 第二层经 n1 扭曲的 3D 柏林噪声
  const warp1 = g.node('product', 5, -0.4, { params: { b: 1.7 } })
  const x2 = g.node('add', 6, -0.6)
  const y2 = g.node('subtract', 6, 0.3)
  const z2 = g.node('wgsl.fma', 6, 1.2, { params: { b: 1.2, c: 2.4 } })
  const c2 = g.node('combine', 7, 0.1, { signature: 'color' })
  const n2 = g.node('perlinNoise', 8, 0.1, { signature: 'color', params: { seed: 17 } })

  // 第三层高光波纹 3D 单纯形
  const scale3 = g.node('product', 7, -1.2, { signature: 'uv', params: { b: [1.85, 1.85] } })
  const s3Split = g.node('split', 8, -1.2)
  const warp2 = g.node('product', 9, 0.1, { params: { b: 1.6 } })
  const x3 = g.node('add', 10, -1.0)
  const y3 = g.node('add', 10, -0.1)
  const c3 = g.node('combine', 11, -0.5, { signature: 'color' })
  const n3 = g.node('simplexNoise', 12, -0.5, { signature: 'color', params: { seed: 42 } })

  // 薄膜光程差 -> 余弦 RGB 干涉光谱
  const tDrift = g.node('product', 12, 1.1, { params: { b: 0.4 } })
  const pPart = g.node('wgsl.fma', 13, 0.3, { params: { b: 1.55 } })
  const phase = g.node('wgsl.fma', 14, -0.1, { params: { b: 0.9 } })
  const rgbPhase = g.node('wgsl.fma', 15, -0.1, {
    signature: 'color',
    params: { b: [6.283, 6.283, 6.283], c: [0.0, 1.12, 2.24] },
  })
  const spectrumCos = g.node('cos', 16, -0.1, { signature: 'color' })
  const spectrum = g.node('wgsl.fma', 17, -0.1, {
    signature: 'color',
    params: { b: [0.46, 0.44, 0.48], c: [0.5, 0.48, 0.54] },
  })

  // 液态金属丝绸高光调制
  const sheenStep = g.node('wgsl.smoothstep', 16, 1.1, { params: { a: 0.16, b: 0.86 } })
  const sheen = g.node('wgsl.fma', 17, 1.1, { params: { b: 0.92, c: 0.18 } })
  const lit = g.node('product', 18, 0.3, { signature: 'color' })
  const output = g.node('output', 19, 0.3)

  g.link(uv, scale, 'a')
  g.link(scale, uvSplit, 'a')
  g.link(uvSplit, c1, 'a', 'x')
  g.link(uvSplit, c1, 'b', 'y')
  g.link(clock, c1, 'c')
  g.link(c1, n1, 'coord')

  g.link(n1, warp1, 'a')
  g.link(uvSplit, x2, 'a', 'x')
  g.link(warp1, x2, 'b')
  g.link(uvSplit, y2, 'a', 'y')
  g.link(warp1, y2, 'b')
  g.link(clock, z2, 'a')
  g.link(x2, c2, 'a')
  g.link(y2, c2, 'b')
  g.link(z2, c2, 'c')
  g.link(c2, n2, 'coord')

  g.link(scale, scale3, 'a')
  g.link(scale3, s3Split, 'a')
  g.link(n2, warp2, 'a')
  g.link(s3Split, x3, 'a', 'x')
  g.link(warp2, x3, 'b')
  g.link(s3Split, y3, 'a', 'y')
  g.link(warp1, y3, 'b')
  g.link(x3, c3, 'a')
  g.link(y3, c3, 'b')
  g.link(clock, c3, 'c')
  g.link(c3, n3, 'coord')

  g.link(clock, tDrift, 'a')
  g.link(n2, pPart, 'a')
  g.link(tDrift, pPart, 'c')
  g.link(n3, phase, 'a')
  g.link(pPart, phase, 'c')
  g.link(phase, rgbPhase, 'a')
  g.link(rgbPhase, spectrumCos, 'a')
  g.link(spectrumCos, spectrum, 'a')

  g.link(n3, sheenStep, 'c')
  g.link(sheenStep, sheen, 'a')
  g.link(spectrum, lit, 'a')
  g.link(sheen, lit, 'b')
  g.link(lit, output, 'surface')

  return g.build()
}

/** 05 量子干涉波：双轨道相干波源实时叠加，呈现莫尔干涉条纹与高能波核。 */
function quantumRipplesGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, -0.6)
  const clock = g.node('time', 0, 0.8, { params: { speed: 1.05 } })

  // 波源 1：椭圆轨道
  const t1x = g.node('product', 1, 0.1, { params: { b: 0.9 } })
  const t1y = g.node('product', 1, 1.0, { params: { b: 1.15 } })
  const c1x = g.node('cos', 2, 0.1)
  const s1y = g.node('sin', 2, 1.0)
  const x1 = g.node('wgsl.fma', 3, 0.1, { params: { b: 0.24, c: 0.5 } })
  const y1 = g.node('wgsl.fma', 3, 1.0, { params: { b: 0.24, c: 0.5 } })
  const p1 = g.node('combine', 4, 0.5)

  // 波源 2：利萨如反向轨道
  const t2x = g.node('wgsl.fma', 1, 1.9, { params: { b: 0.78, c: 1.4 } })
  const t2y = g.node('product', 1, 2.8, { params: { b: -1.05 } })
  const s2x = g.node('sin', 2, 1.9)
  const c2y = g.node('cos', 2, 2.8)
  const x2 = g.node('wgsl.fma', 3, 1.9, { params: { b: 0.26, c: 0.5 } })
  const y2 = g.node('wgsl.fma', 3, 2.8, { params: { b: 0.22, c: 0.5 } })
  const p2 = g.node('combine', 4, 2.3)

  // 双波源距离与行进圆波
  const d1 = g.node('wgsl.distance', 5, -0.1, { signature: 'uv,uv->scalar' })
  const d2 = g.node('wgsl.distance', 5, 1.6, { signature: 'uv,uv->scalar' })
  const tWave1 = g.node('product', 5, 0.75, { params: { b: -4.2 } })
  const tWave2 = g.node('product', 5, 2.45, { params: { b: -3.8 } })
  const ph1 = g.node('wgsl.fma', 6, 0.1, { params: { b: 36 } })
  const ph2 = g.node('wgsl.fma', 6, 1.7, { params: { b: 36 } })
  const w1 = g.node('sin', 7, 0.1)
  const w2 = g.node('sin', 7, 1.7)

  // 相干叠加：|0.5 * (w1 + w2)| ^ 1.35 + 双核指数辉光
  const wSum = g.node('add', 8, 0.6)
  const wAvg = g.node('product', 9, 0.6, { params: { b: 0.5 } })
  const wAbs = g.node('abs', 10, 0.6)
  const wCrisp = g.node('wgsl.pow', 11, 0.6, { params: { b: 1.35 } })

  const d1Neg = g.node('product', 8, -0.7, { params: { b: -13 } })
  const d2Neg = g.node('product', 8, -1.5, { params: { b: -13 } })
  const core1 = g.node('wgsl.exp', 9, -0.7)
  const core2 = g.node('wgsl.exp', 9, -1.5)
  const cores = g.node('add', 10, -1.1)
  const energyRaw = g.node('wgsl.fma', 12, 0.1, { params: { b: 0.82 } })
  const energy = g.node('wgsl.saturate', 13, 0.1)

  // 相位差驱动冰蓝与霓虹洋红双色渐变融合
  const wDiff = g.node('subtract', 11, 1.8)
  const mixRaw = g.node('wgsl.fma', 12, 1.8, { params: { b: 0.35, c: 0.5 } })
  const mixFactor = g.node('wgsl.saturate', 13, 1.8)

  const rampCyan = g.node('ramp', 14, -0.4, {
    params: { shadow: '#050b1a', mid: '#1273f5', highlight: '#85fbff', contrast: 1.24 },
  })
  const rampMagenta = g.node('ramp', 14, 0.85, {
    params: { shadow: '#0c061d', mid: '#9e2ce6', highlight: '#ff9fe7', contrast: 1.24 },
  })
  const finalMix = g.node('mix', 15, 0.25)
  const output = g.node('output', 16, 0.25)

  g.link(clock, t1x, 'a')
  g.link(clock, t1y, 'a')
  g.link(t1x, c1x, 'a')
  g.link(t1y, s1y, 'a')
  g.link(c1x, x1, 'a')
  g.link(s1y, y1, 'a')
  g.link(x1, p1, 'a')
  g.link(y1, p1, 'b')

  g.link(clock, t2x, 'a')
  g.link(clock, t2y, 'a')
  g.link(t2x, s2x, 'a')
  g.link(t2y, c2y, 'a')
  g.link(s2x, x2, 'a')
  g.link(c2y, y2, 'a')
  g.link(x2, p2, 'a')
  g.link(y2, p2, 'b')

  g.link(uv, d1, 'a')
  g.link(p1, d1, 'b')
  g.link(uv, d2, 'a')
  g.link(p2, d2, 'b')
  g.link(clock, tWave1, 'a')
  g.link(clock, tWave2, 'a')
  g.link(d1, ph1, 'a')
  g.link(tWave1, ph1, 'c')
  g.link(d2, ph2, 'a')
  g.link(tWave2, ph2, 'c')
  g.link(ph1, w1, 'a')
  g.link(ph2, w2, 'a')

  g.link(w1, wSum, 'a')
  g.link(w2, wSum, 'b')
  g.link(wSum, wAvg, 'a')
  g.link(wAvg, wAbs, 'a')
  g.link(wAbs, wCrisp, 'a')

  g.link(d1, d1Neg, 'a')
  g.link(d2, d2Neg, 'a')
  g.link(d1Neg, core1, 'a')
  g.link(d2Neg, core2, 'a')
  g.link(core1, cores, 'a')
  g.link(core2, cores, 'b')
  g.link(cores, energyRaw, 'a')
  g.link(wCrisp, energyRaw, 'c')
  g.link(energyRaw, energy, 'a')

  g.link(w1, wDiff, 'a')
  g.link(w2, wDiff, 'b')
  g.link(wDiff, mixRaw, 'a')
  g.link(mixRaw, mixFactor, 'a')

  g.link(energy, rampCyan, 'factor')
  g.link(energy, rampMagenta, 'factor')
  g.link(rampCyan, finalMix, 'a')
  g.link(rampMagenta, finalMix, 'b')
  g.link(mixFactor, finalMix, 'factor')
  g.link(finalMix, output, 'surface')

  return g.build()
}

/** 06 深海焦散光网：双层反向漂移 3D Voronoi 折射光丝交汇闪耀。 */
function oceanCausticsGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const uvSplit = g.node('split', 1, 0)
  const clock = g.node('time', 0, 1.4, { params: { speed: 0.58 } })

  // 层 1：5.0 频率 3D 细胞光丝
  const driftA1 = g.node('product', 2, -0.8, { params: { b: 0.2 } })
  const driftA2 = g.node('product', 2, 0.1, { params: { b: -0.14 } })
  const ax = g.node('wgsl.fma', 3, -0.8, { params: { b: 5 } })
  const ay = g.node('wgsl.fma', 3, 0.1, { params: { b: 5 } })
  const az = g.node('product', 3, 0.9, { params: { b: 0.65 } })
  const coordA = g.node('combine', 4, -0.1, { signature: 'color' })
  const vorA = g.node('voronoiNoise', 5, -0.1, { signature: 'color', params: { jitter: 0.96, seed: 2 } })

  // 层 2：6.8 频率反向漂移 3D 细胞光丝
  const driftB1 = g.node('product', 2, 1.6, { params: { b: -0.18 } })
  const driftB2 = g.node('product', 2, 2.5, { params: { b: 0.16 } })
  const bx = g.node('wgsl.fma', 3, 1.6, { params: { b: 6.8 } })
  const by = g.node('wgsl.fma', 3, 2.5, { params: { b: 6.8 } })
  const bz = g.node('wgsl.fma', 3, 3.3, { params: { b: 0.55, c: 4.2 } })
  const coordB = g.node('combine', 4, 2.2, { signature: 'color' })
  const vorB = g.node('voronoiNoise', 5, 2.2, { signature: 'color', params: { jitter: 0.96, seed: 19 } })

  // 锐化折射光丝，并在双层交汇点叠加高亮耀斑
  const silkA = g.node('wgsl.pow', 6, -0.1, { params: { b: 5.2 } })
  const silkB = g.node('wgsl.pow', 6, 2.2, { params: { b: 5.2 } })
  const sum = g.node('add', 7, 0.5)
  const cross = g.node('product', 7, 1.6)
  const sumBoost = g.node('product', 8, 0.5, { params: { b: 0.75 } })
  const flare = g.node('wgsl.fma', 9, 0.9, { params: { b: 3.2 } })
  const caustic = g.node('wgsl.saturate', 10, 0.9)

  const rampAzure = g.node('ramp', 11, 0.2, {
    params: { shadow: '#021629', mid: '#0777a3', highlight: '#d8fffa', contrast: 1.12 },
  })
  const rampLagoon = g.node('ramp', 11, 1.5, {
    params: { shadow: '#03202b', mid: '#14a89e', highlight: '#f2ffff', contrast: 1.14 },
  })
  const finalMix = g.node('mix', 12, 0.85)
  const output = g.node('output', 13, 0.85)

  g.link(uv, uvSplit, 'a')

  g.link(clock, driftA1, 'a')
  g.link(clock, driftA2, 'a')
  g.link(uvSplit, ax, 'a', 'x')
  g.link(driftA1, ax, 'c')
  g.link(uvSplit, ay, 'a', 'y')
  g.link(driftA2, ay, 'c')
  g.link(clock, az, 'a')
  g.link(ax, coordA, 'a')
  g.link(ay, coordA, 'b')
  g.link(az, coordA, 'c')
  g.link(coordA, vorA, 'coord')

  g.link(clock, driftB1, 'a')
  g.link(clock, driftB2, 'a')
  g.link(uvSplit, bx, 'a', 'x')
  g.link(driftB1, bx, 'c')
  g.link(uvSplit, by, 'a', 'y')
  g.link(driftB2, by, 'c')
  g.link(clock, bz, 'a')
  g.link(bx, coordB, 'a')
  g.link(by, coordB, 'b')
  g.link(bz, coordB, 'c')
  g.link(coordB, vorB, 'coord')

  g.link(vorA, silkA, 'a', 'f1')
  g.link(vorB, silkB, 'a', 'f1')
  g.link(silkA, sum, 'a')
  g.link(silkB, sum, 'b')
  g.link(silkA, cross, 'a')
  g.link(silkB, cross, 'b')
  g.link(sum, sumBoost, 'a')
  g.link(cross, flare, 'a')
  g.link(sumBoost, flare, 'c')
  g.link(flare, caustic, 'a')

  g.link(caustic, rampAzure, 'factor')
  g.link(caustic, rampLagoon, 'factor')
  g.link(rampAzure, finalMix, 'a')
  g.link(rampLagoon, finalMix, 'b')
  g.link(vorB, finalMix, 'factor', 'f1')
  g.link(finalMix, output, 'surface')

  return g.build()
}

/** 07 霓虹万花筒：八重极坐标镜像折叠 + 激光共振细线 + 流动霓虹光谱。 */
function cyberKaleidoscopeGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const centered = g.node('subtract', 1, 0, { signature: 'uv', params: { b: [0.5, 0.5] } })
  const radius = g.node('wgsl.length', 2, -0.6, { signature: 'uv->scalar' })
  const xy = g.node('split', 2, 0.5)
  const angle = g.node('wgsl.atan2', 3, 0.5)
  const clock = g.node('time', 2, 1.7, { params: { speed: 0.72 } })

  // 八重无缝对称折叠：fold = |fract((theta / 2π + 0.5) * 8 + t * 0.16) * 2 - 1|
  const normAngle = g.node('wgsl.fma', 4, 0.5, { params: { b: 1.2732395, c: 4 } })
  const spinShift = g.node('product', 4, 1.5, { params: { b: 0.16 } })
  const sectorRaw = g.node('add', 5, 0.8)
  const sector = g.node('fract', 6, 0.8)
  const foldSigned = g.node('wgsl.fma', 7, 0.8, { params: { b: 2, c: -1 } })
  const fold = g.node('abs', 8, 0.8)

  // 花瓣波与径向环波共振交叉 -> 0.085 / (|petals - rings| + 0.055) 锐利霓虹光丝
  const tPetal = g.node('product', 8, 1.85, { params: { b: -2.4 } })
  const rPetal = g.node('wgsl.fma', 9, -0.3, { params: { b: 14 } })
  const petalIn = g.node('wgsl.fma', 10, 0.4, { params: { b: 3.14159 } })
  const petalSin = g.node('sin', 11, 0.4)
  const petals = g.node('abs', 12, 0.4)

  const tRing = g.node('product', 8, -1.5, { params: { b: -3.6 } })
  const rRing = g.node('wgsl.fma', 9, -1.3, { params: { b: 22 } })
  const ringIn = g.node('wgsl.fma', 10, -1.1, { params: { b: 4.5 } })
  const ringSin = g.node('sin', 11, -1.1)
  const rings = g.node('abs', 12, -1.1)

  const resonanceDiff = g.node('subtract', 13, -0.3)
  const resonanceAbs = g.node('abs', 14, -0.3)
  const denom = g.node('add', 15, -0.3, { params: { b: 0.058 } })
  const laserRaw = g.node('divide', 16, -0.3, { params: { a: 0.088 } })
  const laser = g.node('wgsl.saturate', 17, -0.3)

  // 余弦全彩霓虹光谱随半径与时间流动
  const tHue = g.node('product', 13, 1.55, { params: { b: -0.35 } })
  const rHue = g.node('wgsl.fma', 14, 1.1, { params: { b: 1.45 } })
  const hueScalar = g.node('wgsl.fma', 15, 1.1, { params: { b: 0.42 } })
  const hueVec = g.node('wgsl.fma', 16, 1.1, {
    signature: 'color',
    params: { b: [6.283, 6.283, 6.283], c: [0.0, 2.094, 4.189] },
  })
  const hueCos = g.node('cos', 17, 1.1, { signature: 'color' })
  const palette = g.node('wgsl.fma', 18, 1.1, {
    signature: 'color',
    params: { b: [0.46, 0.46, 0.46], c: [0.54, 0.54, 0.54] },
  })

  const finalColor = g.node('product', 19, 0.35, { signature: 'color' })
  const output = g.node('output', 20, 0.35)

  g.link(uv, centered, 'a')
  g.link(centered, radius, 'a')
  g.link(centered, xy, 'a')
  g.link(xy, angle, 'a', 'y')
  g.link(xy, angle, 'b', 'x')

  g.link(angle, normAngle, 'a')
  g.link(clock, spinShift, 'a')
  g.link(normAngle, sectorRaw, 'a')
  g.link(spinShift, sectorRaw, 'b')
  g.link(sectorRaw, sector, 'a')
  g.link(sector, foldSigned, 'a')
  g.link(foldSigned, fold, 'a')

  g.link(clock, tPetal, 'a')
  g.link(radius, rPetal, 'a')
  g.link(tPetal, rPetal, 'c')
  g.link(fold, petalIn, 'a')
  g.link(rPetal, petalIn, 'c')
  g.link(petalIn, petalSin, 'a')
  g.link(petalSin, petals, 'a')

  g.link(clock, tRing, 'a')
  g.link(radius, rRing, 'a')
  g.link(tRing, rRing, 'c')
  g.link(fold, ringIn, 'a')
  g.link(rRing, ringIn, 'c')
  g.link(ringIn, ringSin, 'a')
  g.link(ringSin, rings, 'a')

  g.link(petals, resonanceDiff, 'a')
  g.link(rings, resonanceDiff, 'b')
  g.link(resonanceDiff, resonanceAbs, 'a')
  g.link(resonanceAbs, denom, 'a')
  g.link(denom, laserRaw, 'b')
  g.link(laserRaw, laser, 'a')

  g.link(clock, tHue, 'a')
  g.link(radius, rHue, 'a')
  g.link(tHue, rHue, 'c')
  g.link(fold, hueScalar, 'a')
  g.link(rHue, hueScalar, 'c')
  g.link(hueScalar, hueVec, 'a')
  g.link(hueVec, hueCos, 'a')
  g.link(hueCos, palette, 'a')

  g.link(palette, finalColor, 'a')
  g.link(laser, finalColor, 'b')
  g.link(finalColor, output, 'surface')

  return g.build()
}

/** 08 等离子反应堆：3D 电弧湍流扭曲的能量约束环、脉动核心与谐波冲击波。 */
function plasmaReactorGraph(): Graph {
  const g = new GraphBuilder()
  const uv = g.node('uv', 0, 0)
  const centered = g.node('subtract', 1, 0, { signature: 'uv', params: { b: [0.5, 0.5] } })
  const radius = g.node('wgsl.length', 2, -0.7, { signature: 'uv->scalar' })
  const scaled = g.node('product', 2, 0.5, { signature: 'uv', params: { b: [7.2, 7.2] } })
  const xy = g.node('split', 3, 0.5)
  const clock = g.node('time', 2, 1.7, { params: { speed: 1.0 } })

  const coord3 = g.node('combine', 4, 0.7, { signature: 'color' })
  const arcNoise = g.node('simplexNoise', 5, 0.7, { signature: 'color', params: { seed: 8 } })
  const jitter = g.node('wgsl.fma', 6, 0.7, { params: { b: 0.16, c: -0.08 } })
  const distR = g.node('add', 7, -0.2)

  // 电弧日冕约束环：0.044 / (|distR - 0.27| + 0.03)
  const ringDelta = g.node('subtract', 8, -1.1, { params: { b: 0.27 } })
  const ringAbs = g.node('abs', 9, -1.1)
  const ringDenom = g.node('add', 10, -1.1, { params: { b: 0.03 } })
  const corona = g.node('divide', 11, -1.1, { params: { a: 0.044 } })

  // 脉动核心：exp(-distR * 8.5) * (0.85 + 0.15 * sin(t * 5))
  const coreExpIn = g.node('product', 8, -0.1, { params: { b: -8.5 } })
  const coreBase = g.node('wgsl.exp', 9, -0.1)
  const tBeat = g.node('product', 8, 1.7, { params: { b: 5.2 } })
  const beatSin = g.node('sin', 9, 1.7)
  const beatAmp = g.node('wgsl.fma', 10, 1.7, { params: { b: 0.16, c: 0.86 } })
  const core = g.node('product', 11, 0.1)

  // 外圈谐波脉冲：pow(0.5 + 0.5 * sin(distR * 36 - t * 5.5), 3.5) * exp(-r * 3.2)
  const tShock = g.node('product', 8, 0.85, { params: { b: -5.5 } })
  const shockPhase = g.node('wgsl.fma', 9, 0.85, { params: { b: 36 } })
  const shockSin = g.node('sin', 10, 0.85)
  const shockNorm = g.node('wgsl.fma', 11, 0.85, { params: { b: 0.5, c: 0.5 } })
  const shockClamped = g.node('wgsl.saturate', 12, 0.85)
  const shockSharp = g.node('wgsl.pow', 13, 0.85, { params: { b: 3.5 } })
  const outerAttenIn = g.node('product', 11, -2.0, { params: { b: -3.2 } })
  const outerAtten = g.node('wgsl.exp', 12, -2.0)
  const shock = g.node('product', 14, 0.6)

  // 合成总亮度并混合电蓝与紫红放电色带
  const sum1 = g.node('add', 12, -0.5)
  const sum2 = g.node('wgsl.fma', 15, -0.2, { params: { b: 0.65 } })
  const intensity = g.node('wgsl.saturate', 16, -0.2)

  const rampArc = g.node('ramp', 17, -0.7, {
    params: { shadow: '#040713', mid: '#1978ff', highlight: '#ebfeff', contrast: 1.18 },
  })
  const rampDischarge = g.node('ramp', 17, 0.65, {
    params: { shadow: '#090416', mid: '#c026d3', highlight: '#ffd4a3', contrast: 1.24 },
  })
  const dischargeMix = g.node('wgsl.smoothstep', 16, 1.15, { params: { a: 0.35, b: 0.88 } })
  const finalMix = g.node('mix', 18, 0.0)
  const output = g.node('output', 19, 0.0)

  g.link(uv, centered, 'a')
  g.link(centered, radius, 'a')
  g.link(centered, scaled, 'a')
  g.link(scaled, xy, 'a')
  g.link(xy, coord3, 'a', 'x')
  g.link(xy, coord3, 'b', 'y')
  g.link(clock, coord3, 'c')
  g.link(coord3, arcNoise, 'coord')
  g.link(arcNoise, jitter, 'a')
  g.link(radius, distR, 'a')
  g.link(jitter, distR, 'b')

  g.link(distR, ringDelta, 'a')
  g.link(ringDelta, ringAbs, 'a')
  g.link(ringAbs, ringDenom, 'a')
  g.link(ringDenom, corona, 'b')

  g.link(distR, coreExpIn, 'a')
  g.link(coreExpIn, coreBase, 'a')
  g.link(clock, tBeat, 'a')
  g.link(tBeat, beatSin, 'a')
  g.link(beatSin, beatAmp, 'a')
  g.link(coreBase, core, 'a')
  g.link(beatAmp, core, 'b')

  g.link(clock, tShock, 'a')
  g.link(distR, shockPhase, 'a')
  g.link(tShock, shockPhase, 'c')
  g.link(shockPhase, shockSin, 'a')
  g.link(shockSin, shockNorm, 'a')
  g.link(shockNorm, shockClamped, 'a')
  g.link(shockClamped, shockSharp, 'a')
  g.link(radius, outerAttenIn, 'a')
  g.link(outerAttenIn, outerAtten, 'a')
  g.link(shockSharp, shock, 'a')
  g.link(outerAtten, shock, 'b')

  g.link(corona, sum1, 'a')
  g.link(core, sum1, 'b')
  g.link(shock, sum2, 'a')
  g.link(sum1, sum2, 'c')
  g.link(sum2, intensity, 'a')

  g.link(intensity, rampArc, 'factor')
  g.link(intensity, rampDischarge, 'factor')
  g.link(arcNoise, dischargeMix, 'c')
  g.link(rampArc, finalMix, 'a')
  g.link(rampDischarge, finalMix, 'b')
  g.link(dischargeMix, finalMix, 'factor')
  g.link(finalMix, output, 'surface')

  return g.build()
}

// ── 经典材质案例（保持与既有文档及预设兼容） ───────────────────────────────────

function pulseGraph(): Graph {
  const clock = presetNode('time', 0, 180)
  const rate = presetNode('product', 230, 180, { b: 0.35 })
  const shift = presetNode('combine', 460, 180, { a: 0, b: 0 })
  const uv = presetNode('uv', 460, 20)
  const trs = presetNode('transformMatrix', 690, 160, { scale: [5, 5] })
  const xform = presetNode('transform', 940, 40)
  const perlin = presetNode('perlinNoise', 1190, 24)
  const ramp = presetNode('ramp', 1450, 24, {
    shadow: '#211535',
    mid: '#a3366c',
    highlight: '#ffbc92',
    contrast: 1.25,
  })
  const output = presetNode('output', 1710, 44)
  return {
    nodes: [clock, rate, shift, uv, trs, xform, perlin, ramp, output],
    edges: [
      { from: clock.id, to: rate.id, input: 'a' },
      { from: rate.id, to: shift.id, input: 'b' },
      { from: shift.id, to: trs.id, input: 'translate' },
      { from: uv.id, to: xform.id, input: 'coord' },
      { from: trs.id, to: xform.id, input: 'matrix' },
      { from: xform.id, to: perlin.id, input: 'coord' },
      { from: perlin.id, to: ramp.id, input: 'factor' },
      { from: ramp.id, to: output.id, input: 'surface' },
    ],
  }
}

function glacierGraph(): Graph {
  const graph = defaultGraph()
  const trs = graph.nodes.find((n) => n.kind === 'transformMatrix')!
  const base = graph.nodes.find((n) => n.kind === 'simplexNoise')!
  const ramp = graph.nodes.find((n) => n.kind === 'ramp')!
  Object.assign(trs.params, { scale: [7, 7] })
  const source = presetNode('voronoiNoise', base.x, base.y, { jitter: 0.88 })
  graph.nodes[graph.nodes.indexOf(base)] = source
  for (const edge of graph.edges) {
    if (edge.to === base.id) edge.to = source.id
    if (edge.from === base.id) {
      edge.from = source.id
      edge.output = 'f1'
    }
  }
  Object.assign(ramp.params, { shadow: '#112b31', mid: '#3f8d89', highlight: '#ceecd1', contrast: 1.08 })
  return graph
}

function indigoGraph(): Graph {
  const graph = defaultGraph()
  const trs = graph.nodes.find((n) => n.kind === 'transformMatrix')!
  const base = graph.nodes.find((n) => n.kind === 'simplexNoise')!
  const ramp = graph.nodes.find((n) => n.kind === 'ramp')!
  const output = graph.nodes.find((n) => n.kind === 'output')!
  Object.assign(trs.params, { scale: [6, 6], rotation: 24 })
  const cells = presetNode('voronoiNoise', base.x, base.y, { jitter: 0.9 })
  const edgeDiff = presetNode('subtract', base.x + 250, base.y + 18)
  ramp.x += 250
  output.x += 250
  graph.nodes[graph.nodes.indexOf(base)] = cells
  graph.nodes.splice(graph.nodes.indexOf(ramp), 0, edgeDiff)
  graph.edges = graph.edges.filter((e) => e.from !== base.id && e.to !== base.id)
  graph.edges.push(
    { from: 'transform-1', to: cells.id, input: 'coord' },
    { from: cells.id, output: 'f2', to: edgeDiff.id, input: 'a' },
    { from: cells.id, output: 'f1', to: edgeDiff.id, input: 'b' },
    { from: edgeDiff.id, to: ramp.id, input: 'factor' },
  )
  Object.assign(ramp.params, { shadow: '#1b1a38', mid: '#5c5491', highlight: '#d2bcee', contrast: 1.5 })
  return graph
}

// ── 案例目录 ───────────────────────────────────────────────────────────────────

const showcaseDefinitions = [
  {
    id: 'aurora-warp',
    code: 'FX—001',
    title: '极光域扭曲',
    en: 'Aurora Domain Warp',
    category: 'fluid',
    animated: true,
    tint: '#6ef5d2',
    description: '双层 3D 单纯形噪声实时扭曲三维柏林场，形成翡翠青与电光紫交织流动的脊状极光帷幕。',
    tags: ['3D Simplex', '域扭曲', '脊状极光'],
    build: auroraWarpGraph,
  },
  {
    id: 'chromatic-vortex',
    code: 'FX—002',
    title: '星云漩涡',
    en: 'Chromatic Vortex',
    category: 'optical',
    animated: true,
    tint: '#ffbe6b',
    description: '无缝极坐标对数旋臂与 3D 湍流云气绕事件视界旋转，中心环绕炽热吸积光环。',
    tags: ['极坐标', '吸积盘', '3D 湍流'],
    build: chromaticVortexGraph,
  },
  {
    id: 'molten-caustics',
    code: 'FX—003',
    title: '熔岩裂晶',
    en: 'Molten Magma Veins',
    category: 'fluid',
    animated: true,
    tint: '#ff6e3b',
    description: '3D 单纯形扰动三维 Voronoi 晶格，F2 − F1 裂隙随晶胞相位持续脉动出炽热熔浆。',
    tags: ['3D Voronoi', 'F2−F1 裂隙', '脉动热源'],
    build: moltenCausticsGraph,
  },
  {
    id: 'iridescent-silk',
    code: 'FX—004',
    title: '虹彩液态膜',
    en: 'Iridescent Liquid Silk',
    category: 'fluid',
    animated: true,
    tint: '#c084fc',
    description: '三层 3D 噪声级联扭曲光程差，配合解析余弦 RGB 薄膜干涉生成液态珍珠虹彩光泽。',
    tags: ['余弦光谱', '薄膜干涉', '液态金属'],
    build: iridescentSilkGraph,
  },
  {
    id: 'cyber-kaleidoscope',
    code: 'FX—005',
    title: '霓虹万花筒',
    en: 'Neon Kaleidoscope',
    category: 'optical',
    animated: true,
    tint: '#f472b6',
    description: '八重无缝极坐标镜像折叠与径向谐波共振，折射出锐利流动的赛博激光曼陀罗。',
    tags: ['八重对称', '激光共振', '全彩光谱'],
    build: cyberKaleidoscopeGraph,
  },
  {
    id: 'quantum-ripples',
    code: 'FX—006',
    title: '量子干涉波',
    en: 'Quantum Wave Interference',
    category: 'optical',
    animated: true,
    tint: '#67e8f9',
    description: '双轨道相干波源沿椭圆与利萨如轨迹环行，实时叠加出高对比度干涉条纹与发光波核。',
    tags: ['双波源干涉', '利萨如轨道', '莫尔条纹'],
    build: quantumRipplesGraph,
  },
  {
    id: 'ocean-caustics',
    code: 'FX—007',
    title: '深海焦散光网',
    en: 'Oceanic Caustics',
    category: 'fluid',
    animated: true,
    tint: '#38bdf8',
    description: '两层反向漂移的 3D Voronoi 焦散光丝在交汇处触发聚焦耀斑，还原日光穿透海面的水底光网。',
    tags: ['双层焦散', '3D Voronoi', '水下光学'],
    build: oceanCausticsGraph,
  },
  {
    id: 'plasma-reactor',
    code: 'FX—008',
    title: '等离子反应堆',
    en: 'Plasma Energy Core',
    category: 'optical',
    animated: true,
    tint: '#60a5fa',
    description: '三维电弧噪声扰动高能约束日冕环，搭配心率脉动反应核与向外扩散的谐波冲击场。',
    tags: ['电弧日冕', '脉冲核心', '谐波冲击'],
    build: plasmaReactorGraph,
  },
  {
    id: 'pulse',
    code: 'MAT—004',
    title: '流光柏林',
    en: 'Neon Perlin',
    category: 'classic',
    animated: true,
    tint: '#f6919f',
    description: '时间节点驱动变换矩阵平移采样柏林噪声，入门级连续流光纹理图结构。',
    tags: ['入门动态', '2D Perlin', 'TRS 变换'],
    build: pulseGraph,
  },
  {
    id: 'amber',
    code: 'MAT—001',
    title: '琥珀单纯形',
    en: 'Amber Simplex',
    category: 'classic',
    animated: false,
    tint: '#d5a76b',
    description: '经典的 UV 缩放变换与单纯形噪声组合，经暖金琥珀色带映射生成有机大理石质感。',
    tags: ['基础模板', '2D Simplex', '琥珀色带'],
    build: defaultGraph,
  },
  {
    id: 'glacier',
    code: 'MAT—002',
    title: '冰川晶胞',
    en: 'Glacial Cells',
    category: 'classic',
    animated: false,
    tint: '#9acbbb',
    description: '基于细胞噪声最近距离 F1 构建冰晶细胞质感，适合作为冰面或生物表皮基底。',
    tags: ['基础模板', 'Voronoi F1', '冰川冷色'],
    build: glacierGraph,
  },
  {
    id: 'indigo',
    code: 'MAT—003',
    title: '靛蓝晶脉',
    en: 'Indigo Veins',
    category: 'classic',
    animated: false,
    tint: '#a9a7d4',
    description: '提取细胞噪声 F2 与 F1 差值勾勒锐利晶格脉络，呈现矿物切片般的几何纹理。',
    tags: ['基础模板', 'F2−F1 边缘', '晶格脉络'],
    build: indigoGraph,
  },
] as const

export type ShowcaseId = (typeof showcaseDefinitions)[number]['id']
export const showcaseCases: readonly ShowcaseCase[] = showcaseDefinitions

export function isShowcaseId(value: unknown): value is ShowcaseId {
  return typeof value === 'string' && showcaseCases.some((c) => c.id === value)
}

export function showcaseInfo(id: ShowcaseId): ShowcaseCase {
  const item = showcaseCases.find((c) => c.id === id)
  if (!item) throw new Error('未知的着色器案例')
  return item
}

export function showcaseGraph(id: ShowcaseId): Graph {
  return showcaseInfo(id).build()
}
