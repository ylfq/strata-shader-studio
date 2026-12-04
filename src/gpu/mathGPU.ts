import { VarNode, type Node } from 'three/webgpu'
import {
  bvec2,
  bvec3,
  bvec4,
  ivec2,
  ivec3,
  ivec4,
  uvec2,
  uvec3,
  uvec4,
  vec2,
  vec3,
  vec4,
  wgsl,
  wgslFn,
} from 'three/tsl'
import {
  components,
  laneCount,
  laneType,
  matrixDims,
  shortVector,
  typeName,
  vectorTypes,
  type MathSpec,
  type MathType,
  type Width,
} from '../math/types'

export type GPULane = Node<'float'> | Node<'int'> | Node<'uint'> | Node<'bool'>

type NativeVector =
  | typeof vec2
  | typeof vec3
  | typeof vec4
  | typeof ivec2
  | typeof ivec3
  | typeof ivec4
  | typeof uvec2
  | typeof uvec3
  | typeof uvec4
  | typeof bvec2
  | typeof bvec3
  | typeof bvec4

const vectors: Record<string, NativeVector> = {
  vec2,
  vec3,
  vec4,
  ivec2,
  ivec3,
  ivec4,
  uvec2,
  uvec3,
  uvec4,
  bvec2,
  bvec3,
  bvec4,
}
const columnTypes = vectorTypes.scalar

function pack(type: MathType, lanes: GPULane[], offset = 0): Node {
  const count = laneCount(type)
  if (count === 1) return lanes[offset]!
  const tag = shortVector(laneType(type), count as Width)
  const ctor = vectors[tag] as (...args: GPULane[]) => Node
  return ctor(...lanes.slice(offset, offset + count))
}

type NativeCall = (args: Record<string, Node>) => Node
interface Chunk {
  arg: number
  key: string
  type: MathType
  offset: number
}
interface NativeOperation {
  chunks: Chunk[]
  functions: NativeCall[]
  rows: number
}

const cache = new WeakMap<MathSpec, NativeOperation>()
const helpers = new Map<string, ReturnType<typeof wgsl>>()
let sequence = 0

function compileOperation(spec: MathSpec): NativeOperation {
  const cached = cache.get(spec)
  if (cached) return cached
  const name = 'strataMath' + ++sequence
  const includes: ReturnType<typeof wgsl>[] = []
  if (spec.wgslPrelude) {
    let helper = helpers.get(spec.wgslPrelude)
    if (!helper) {
      helper = wgsl(spec.wgslPrelude)
      helpers.set(spec.wgslPrelude, helper)
    }
    includes.push(helper)
  }
  const decl = (paramName: string, item: MathType) => `${paramName}: ${typeName(item)}`
  const signature = (fn: string, args: string[], out: MathType) => `fn ${fn}(${args.join(', ')}) -> ${typeName(out)}`
  const body = spec.wgslBody ? spec.wgsl : `return ${spec.wgsl};`
  const core = `${signature(
    name,
    spec.inputs.map(input => decl(input.key, input.type)),
    spec.output,
  )} {\n${body}\n}`

  const chunks: Chunk[] = []
  const coreArgs = spec.inputs.map((input, arg) => {
    const mat = matrixDims(input.type)
    if (!mat) {
      const key = 's' + arg
      chunks.push({ arg, key, type: input.type, offset: 0 })
      return key
    }
    const [cols, rows] = mat
    const columns = Array.from({ length: cols }, (_, c) => {
      const key = 's' + arg + 'c' + c
      chunks.push({ arg, key, type: columnTypes[rows], offset: c * rows })
      return key
    })
    return `${typeName(input.type)}(${columns.join(', ')})`
  })

  const mat = matrixDims(spec.output)
  let functions: NativeCall[]
  if (!mat && !spec.inputs.some(input => matrixDims(input.type))) {
    for (const chunk of chunks) chunk.key = spec.inputs[chunk.arg]!.key
    functions = [wgslFn<Record<string, Node>>(core, includes)]
  } else {
    // Three 的原生函数接口只识别方阵。边界处按列传递向量，在着色器内部还原矩阵。
    const include = wgsl(core, includes)
    const output = mat ? columnTypes[mat[1]] : spec.output
    functions = Array.from({ length: mat?.[0] ?? 1 }, (_, col) => {
      const header = signature(
        name + 'Column' + col,
        chunks.map(chunk => decl(chunk.key, chunk.type)),
        output,
      )
      const call = name + '(' + coreArgs.join(', ') + ')' + (mat ? '[' + col + ']' : '')
      return wgslFn<Record<string, Node>>(header + ' { return ' + call + '; }', [include])
    })
  }
  const operation = { chunks, functions, rows: mat?.[1] ?? laneCount(spec.output) }
  cache.set(spec, operation)
  return operation
}

/** 按签名生成 WGSL 原生运算，保持各分量的数值类型。矩阵统一按列展开。 */
export function gpuMath(spec: MathSpec, operands: GPULane[][]): GPULane[] {
  const operation = compileOperation(spec)
  const args: Record<string, Node> = {}
  for (const chunk of operation.chunks) args[chunk.key] = pack(chunk.type, operands[chunk.arg]!, chunk.offset)
  const result: GPULane[] = []
  for (const fn of operation.functions) {
    // 先绑定临时变量，多个下游读取不同分量时只求值一次。
    const value: Node = new VarNode(fn(args))
    if (operation.rows === 1) result.push(value as GPULane)
    else {
      const vector = value as Node & Partial<Record<(typeof components)[number], GPULane>>
      for (const key of components.slice(0, operation.rows)) {
        const lane = vector[key]
        if (!lane) throw new Error(`运算 ${spec.id} 缺少输出分量 ${key}`)
        result.push(lane)
      }
    }
  }
  return result
}
