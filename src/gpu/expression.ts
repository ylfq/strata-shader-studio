import { MeshBasicNodeMaterial, VarNode, type Node, type UniformNode } from 'three/webgpu'
import {
  abs,
  add,
  cos,
  div,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  mul,
  normalView,
  pow,
  select,
  sin,
  sRGBTransferEOTF,
  sqrt,
  sub,
  uniform,
  uv,
  vec3,
} from 'three/tsl'
import { compileGraph, definitionOf, type Graph, type GraphIndex, type Kind, type ScalarOps } from '../graph'
import { isSplit } from '../graph/catalog'
import { splitInputs } from '../graph/types'
import { laneCount, laneType, type ScalarType } from '../math/types'
import { gpuMath, type GPULane } from './mathGPU'
import type { UniformStore } from './uniforms'

const f = (v: GPULane | number): Node<'float'> => (typeof v === 'number' ? float(v) : float(v))
const binary =
  (op: (a: Node<'float'>, b: Node<'float'>) => Node<'float'>) =>
  (a: GPULane | number, b: GPULane | number) =>
    op(f(a), f(b))
const unary = (op: (a: Node<'float'>) => Node<'float'>) => (a: GPULane | number) => op(f(a))

/** 以任意节点为终点构建共享 TSL 表达式分量。 */
export function buildLanes(
  source: Graph | GraphIndex,
  targetId: string,
  store: UniformStore,
  coordX: Node<'float'>,
  coordY: Node<'float'>,
  seconds: Node<'float'>,
  usedUniforms?: Set<string>,
): GPULane[] {
  const wrap = (lane: GPULane) => new VarNode(lane, null, true) as GPULane
  const ops: ScalarOps<GPULane> = {
    n: v => float(v),
    let: wrap,
    add: binary(add),
    sub: binary(sub),
    mul: binary(mul),
    div: binary(div),
    min: binary(min),
    max: binary(max),
    pow: binary(pow),
    fract: unary(fract),
    floor: unary(floor),
    abs: unary(abs),
    sin: unary(sin),
    cos: unary(cos),
    sqrt: unary(sqrt),
    math: (spec, args) => gpuMath(spec, args),
    param: (id, key, value, channel, valueType = 'scalar') =>
      store.acquire(id, key, value, channel, valueType, usedUniforms),
  }
  return compileGraph(source, targetId, ops, wrap)(coordX, coordY, seconds)
}

function outputLayout(kind: Kind | undefined): { family: ScalarType; width: number } {
  if (!kind) return { family: 'scalar', width: 3 }
  if (isSplit(kind)) {
    const type = splitInputs[kind]
    return { family: laneType(type), width: laneCount(type) }
  }
  const output = definitionOf(kind).output
  if (!output) return { family: 'scalar', width: 3 }
  return { family: laneType(output), width: laneCount(output) }
}

function laneToFloat(lane: GPULane, family: ScalarType): Node<'float'> {
  if (family === 'bool') return select(lane as Node<'bool'>, float(1), float(0)) as unknown as Node<'float'>
  return float(lane)
}

/** 按统一可视化规则取前三个分量转为 RGB：整数转浮点，布尔显示为 0 或 1。 */
export function lanesToRGB(lanes: GPULane[], kind: Kind | undefined): Node<'vec3'> {
  const { family, width } = outputLayout(kind)
  if (width === 1) {
    const gray = laneToFloat(lanes[0]!, family)
    return vec3(gray, gray, gray)
  }
  const r = laneToFloat(lanes[0]!, family)
  const g = width >= 2 ? laneToFloat(lanes[1]!, family) : float(0)
  const b = width >= 3 ? laneToFloat(lanes[2]!, family) : float(0)
  return vec3(r, g, b)
}

// 光照只用于球体展示，平面预览、缩略图和导出的 PNG 保留原始纹理颜色。
function dotLight(): Node<'float'> {
  return normalView.dot(vec3(-0.43, 0.56, 0.71)).max(0).mul(0.72).add(0.36)
}

export interface SurfaceMaterialHandle {
  material: MeshBasicNodeMaterial
  sphere: UniformNode<'float', number> | null
}

/** 构造画布显示材质（输出经过 sRGBTransferEOTF 抵消画布线性到 sRGB 转换）。 */
export function makeSurfaceMaterial(
  source: Graph | GraphIndex,
  targetId: string | undefined,
  targetKind: Kind | undefined,
  store: UniformStore,
  usedUniforms: Set<string>,
  options?: { sphere?: boolean },
): SurfaceMaterialHandle {
  const coord = uv()
  const lanes = targetId ? buildLanes(source, targetId, store, coord.x, coord.y, store.seconds, usedUniforms) : null
  const rgb = lanes ? lanesToRGB(lanes, targetKind) : vec3(0)
  const sphere = options?.sphere ? uniform(0) : null
  const shaded = sphere ? rgb.mul(mix(float(1), dotLight(), sphere)) : rgb
  const material = new MeshBasicNodeMaterial()
  material.colorNode = sRGBTransferEOTF(shaded.clamp()) as Node<'vec3'>
  material.toneMapped = false
  return { material, sphere }
}

/**
 * 构造离屏渲染目标导出材质。
 * 渲染到离屏 RenderTarget 时渲染器不做输出色彩空间转换，直接输出编码后的 RGB。
 */
export function makeExportMaterial(
  source: Graph | GraphIndex,
  targetId: string | undefined,
  targetKind: Kind | undefined,
  store: UniformStore,
  usedUniforms: Set<string>,
  coordOverride?: { x: Node<'float'>; y: Node<'float'> },
): MeshBasicNodeMaterial {
  const coord = coordOverride ?? uv()
  const lanes = targetId ? buildLanes(source, targetId, store, coord.x, coord.y, store.seconds, usedUniforms) : null
  const rgb = lanes ? lanesToRGB(lanes, targetKind) : vec3(0)
  const material = new MeshBasicNodeMaterial()
  material.colorNode = rgb.clamp() as Node<'vec3'>
  material.toneMapped = false
  return material
}
