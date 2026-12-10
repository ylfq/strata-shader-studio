import { FunctionNode, VarNode, type Node } from 'three/webgpu'
import { wgslFn } from 'three/tsl'
import { typeName, type MathSpec, type WgslHelper } from '../math/types'

type NativeCall = (args: Record<string, Node>) => Node

const fnCache = new WeakMap<MathSpec, NativeCall>()
const helperCache = new WeakMap<WgslHelper, FunctionNode<Record<string, Node>>>()

function compileHelper(helper: WgslHelper): FunctionNode<Record<string, Node>> {
  const cached = helperCache.get(helper)
  if (cached) return cached
  const deps = helper.includes?.map(compileHelper) ?? []
  const node = new FunctionNode<Record<string, Node>>(helper.code, deps, 'wgsl')
  helperCache.set(helper, node)
  return node
}

function compileOperation(spec: MathSpec): NativeCall {
  const cached = fnCache.get(spec)
  if (cached) return cached
  const includes = spec.wgslIncludes?.map(compileHelper) ?? []
  const params = spec.inputs.map(input => `${input.key}: ${typeName(input.type)}`).join(', ')
  const body = spec.wgslBody ? spec.wgsl : `return ${spec.wgsl};`
  // 匿名 wgslFn 由 Three.js NodeBuilder 自动分配每着色器唯一函数名，避免全局命名冲突。
  const core = `fn (${params}) -> ${typeName(spec.output)} {\n${body}\n}`
  const fn = wgslFn<Record<string, Node>>(core, includes)
  fnCache.set(spec, fn)
  return fn
}

/** 按签名直接调用原生 WGSL 函数，输入与输出均为单个强类型 Node（支持标量、向量与方阵）。 */
export function gpuMath(spec: MathSpec, operands: Node[]): Node {
  const fn = compileOperation(spec)
  const args: Record<string, Node> = {}
  for (let i = 0; i < spec.inputs.length; i++) args[spec.inputs[i]!.key] = operands[i]!
  return new VarNode(fn(args), null, true)
}
