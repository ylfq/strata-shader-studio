import { MeshBasicNodeMaterial, VarNode, type Node, type UniformNode } from 'three/webgpu'
import {
  abs,
  add,
  bool,
  bvec2,
  bvec3,
  bvec4,
  cos,
  div,
  element,
  float,
  floor,
  fract,
  int,
  ivec2,
  ivec3,
  ivec4,
  mat2,
  mat3,
  mat4,
  max,
  min,
  mix,
  mul,
  normalView,
  pow,
  select,
  sin,
  split,
  sqrt,
  sRGBTransferEOTF,
  sub,
  uint,
  uniform,
  uv,
  uvec2,
  uvec3,
  uvec4,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {
  compileGraph,
  definitionOf,
  nodeSignature,
  type GNode,
  type Graph,
  type GraphIndex,
  type ShaderOps,
} from '../graph'
import {
  laneCount,
  laneType,
  matrixSize,
  type MathType,
  type MatrixType,
  type ScalarType,
  type VectorType,
} from '../math/types'
import { gpuMath } from './mathGPU'
import type { UniformStore } from './uniforms'

type NodeCtor = (...args: Node[]) => Node

const vectorCtors: Record<VectorType, NodeCtor> = {
  uv: vec2 as unknown as NodeCtor,
  color: vec3 as unknown as NodeCtor,
  vec4: vec4 as unknown as NodeCtor,
  ivec2: ivec2 as unknown as NodeCtor,
  ivec3: ivec3 as unknown as NodeCtor,
  ivec4: ivec4 as unknown as NodeCtor,
  uvec2: uvec2 as unknown as NodeCtor,
  uvec3: uvec3 as unknown as NodeCtor,
  uvec4: uvec4 as unknown as NodeCtor,
  bvec2: bvec2 as unknown as NodeCtor,
  bvec3: bvec3 as unknown as NodeCtor,
  bvec4: bvec4 as unknown as NodeCtor,
}

const matrixCtors: Record<MatrixType, NodeCtor> = {
  mat2: mat2 as unknown as NodeCtor,
  mat3: mat3 as unknown as NodeCtor,
  mat4: mat4 as unknown as NodeCtor,
}

const asNode = (v: Node | number): Node => (typeof v === 'number' ? float(v) : v)
const binary = (op: (a: Node, b: Node) => Node) => (a: Node | number, b: Node | number) => op(asNode(a), asNode(b))
const unary = (op: (a: Node) => Node) => (a: Node | number) => op(asNode(a))

function zeroScalar(family: ScalarType): Node {
  switch (family) {
    case 'int':
      return int(0)
    case 'uint':
      return uint(0)
    case 'bool':
      return bool(false)
    default:
      return float(0)
  }
}

function zeroValue(type: MathType): Node {
  const mSize = matrixSize(type)
  if (mSize) return matrixCtors[type as MatrixType](...Array<Node>(mSize * mSize).fill(float(0)))
  if (laneCount(type) === 1) return zeroScalar(laneType(type))
  return vectorCtors[type as VectorType](zeroScalar(laneType(type)))
}

/** 以任意节点为终点构建共享 TSL 表达式值（标量、向量或方阵）。 */
export function buildExpression(
  source: Graph | GraphIndex,
  targetId: string,
  store: UniformStore,
  coord: Node<'vec2'>,
  seconds: Node<'float'>,
  usedUniforms?: Set<string>,
  targetOutput?: string,
): Node {
  const ops: ShaderOps<Node> = {
    n: v => float(v),
    zero: zeroValue,
    let: value => new VarNode(value, null, true),
    vec: (type, ...args) => vectorCtors[type](...args),
    mat: (type, ...args) => matrixCtors[type](...args),
    comp: (vector, key) => split(vector, key),
    col: (matrix, index) => matColumn(matrix, uint(index)),
    add: binary(add as unknown as (a: Node, b: Node) => Node),
    sub: binary(sub as unknown as (a: Node, b: Node) => Node),
    mul: binary(mul as unknown as (a: Node, b: Node) => Node),
    div: binary(div as unknown as (a: Node, b: Node) => Node),
    min: binary(min as unknown as (a: Node, b: Node) => Node),
    max: binary(max as unknown as (a: Node, b: Node) => Node),
    pow: binary(pow as unknown as (a: Node, b: Node) => Node),
    fract: unary(fract as unknown as (a: Node) => Node),
    floor: unary(floor as unknown as (a: Node) => Node),
    abs: unary(abs as unknown as (a: Node) => Node),
    sin: unary(sin as unknown as (a: Node) => Node),
    cos: unary(cos as unknown as (a: Node) => Node),
    sqrt: unary(sqrt as unknown as (a: Node) => Node),
    math: (spec, args) => gpuMath(spec, args),
    param: (id, key, value, channel, valueType = 'scalar') =>
      store.acquire(id, key, value, channel, valueType, usedUniforms),
  }
  return compileGraph(source, targetId, ops, coord, seconds, targetOutput)
}

const matColumn = element as unknown as (matrix: Node, index: Node) => Node
const selectNode = select as unknown as (cond: Node, ifTrue: Node, ifFalse: Node) => Node
const floatOf = float as unknown as (value: Node) => Node<'float'>
const vec2Of = vec2 as unknown as (...args: Node[]) => Node<'vec2'>
const vec3Of = vec3 as unknown as (...args: Node[]) => Node<'vec3'>

/** 按统一可视化规则将任意原生节点值转为 RGB：标量灰度显示，二维补零，四维取前三，方阵取前三个元素。 */
export function valueToRGB(
  value: Node,
  node: { kind: string; signature?: string | undefined } | undefined,
): Node<'vec3'> {
  const sig = node ? nodeSignature(node) : undefined
  const def = node ? definitionOf(node.kind) : undefined
  const previewType: MathType = sig?.previewType ?? def?.previewType ?? sig?.output ?? 'color'
  const mSize = matrixSize(previewType)
  if (mSize === 2) {
    const m = new VarNode(value, null, true)
    const c0 = matColumn(m, uint(0))
    const c1 = matColumn(m, uint(1))
    return vec3Of(split(c0, 'x'), split(c0, 'y'), split(c1, 'x'))
  }
  if (mSize === 3) return matColumn(value, uint(0)) as Node<'vec3'>
  if (mSize === 4) return split(matColumn(value, uint(0)), 'xyz') as Node<'vec3'>

  const family = laneType(previewType)
  const width = laneCount(previewType)
  if (width === 1) {
    const gray = family === 'bool' ? selectNode(value, float(1), float(0)) : floatOf(value)
    return vec3Of(gray)
  }
  if (width === 2) {
    const xy =
      family === 'scalar' ? value : family === 'bool' ? selectNode(value, vec2(1), vec2(0)) : vec2Of(value)
    return vec3Of(xy, float(0))
  }
  const xyz = width === 4 ? split(value, 'xyz') : value
  if (family === 'scalar') return xyz as Node<'vec3'>
  if (family === 'bool') return selectNode(xyz, vec3(1), vec3(0)) as Node<'vec3'>
  return vec3Of(xyz)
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
  target: GNode | undefined,
  store: UniformStore,
  usedUniforms: Set<string>,
  options?: { sphere?: boolean },
): SurfaceMaterialHandle {
  const value = target ? buildExpression(source, target.id, store, uv(), store.seconds, usedUniforms) : null
  const rgb = value ? valueToRGB(value, target) : vec3(0)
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
  target: GNode | undefined,
  store: UniformStore,
  usedUniforms: Set<string>,
  coordOverride?: { x: Node<'float'>; y: Node<'float'> },
): MeshBasicNodeMaterial {
  const coord = coordOverride ? vec2(coordOverride.x, coordOverride.y) : uv()
  const value = target ? buildExpression(source, target.id, store, coord, store.seconds, usedUniforms) : null
  const rgb = value ? valueToRGB(value, target) : vec3(0)
  const material = new MeshBasicNodeMaterial()
  material.colorNode = rgb.clamp() as Node<'vec3'>
  material.toneMapped = false
  return material
}
