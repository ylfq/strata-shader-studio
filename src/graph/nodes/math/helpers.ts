import {
  arg,
  isScalarType,
  laneCount,
  laneType,
  op,
  typeName,
  vectorTypes,
  widths,
  type MathInput,
  type MathSpec,
  type MathType,
  type Width,
} from '../../../math/types'
import { defineNode, rangeParam, tupleParam, type ParamSpec, type SignatureSpec } from '../../define'
import type { NodeCompiler, NodeDefinition } from '../../types'

export const scalarMathGroup = '标量数学'
export const shortcutMathGroup = '数学'
export const shortcutMathColor = '#a9a0c9'
export const bitMathGroup = '整数与位运算'
export const vectorMathGroup = '向量运算'
export const matrixMathGroup = '矩阵运算'
export const packingMathGroup = '打包与解包'
export const logicMathGroup = '比较与逻辑'

export const floatArg = (key: string, value: number, label?: string): MathInput => arg(key, 'scalar', value, label)

export const threeFloats = (a: number, b: number, c: number, labels: [string, string, string]): MathInput[] => [
  floatArg('a', a, labels[0]),
  floatArg('b', b, labels[1]),
  floatArg('c', c, labels[2]),
]

export const intTypes = ['int', 'uint'] as const
export type IntType = (typeof intTypes)[number]

export function intMeta(type: IntType) {
  const signed = type === 'int'
  return {
    signed,
    suffix: signed ? 'I32' : 'U32',
    tag: signed ? 'i32' : 'u32',
    a: arg('a', type, signed ? -19 : 19),
    b: arg('b', type, 3),
  }
}

export function matrixIdentity(size: Width): number[] {
  return Array.from({ length: size * size }, (_, i) => Number(Math.floor(i / size) === i % size))
}

export function shaderPack(parts: string[], bits: number): string {
  return parts.map((v, i) => `((${v} & ${2 ** bits - 1}u) << ${i * bits}u)`).join(' | ')
}

export function shaderPart(i: number, bits: number, signed: boolean): string {
  const value = `((a >> ${i * bits}u) & ${2 ** bits - 1}u)`
  if (!signed) return value
  const sign = 2 ** (bits - 1)
  return `(i32(${value} ^ ${sign}u) - ${sign})`
}

export interface WgslEmitContext {
  inputTypes: readonly MathType[]
  outputType: MathType
  inWgsl: readonly string[]
  outWgsl: string
}

export type WgslTemplate = string | ((ctx: WgslEmitContext) => string | { wgsl: string; wgslBody?: boolean })

export interface MathSignatureSpec {
  id?: string
  label?: string
  en?: string
  inputs: MathInput[]
  output: MathType
  wgsl: WgslTemplate
  wgslBody?: boolean
}

export interface PolymorphicMathSpec {
  kind: string
  label: string
  en?: string
  name: string
  group: string
  color?: string
  icon?: string
  formula?: string
  description?: string
  libraryName?: string
  libraryGroup?: string
  component?: boolean
  quickSearch?: boolean
  search?: string[]
  overloadable?: boolean
  /** 允许同标量族的标量自动广播到本节点的向量输入端口。 */
  broadcast?: boolean
  /**
   * WGSL 原生支持向量与标量直接运算的输入端口：
   * - `'binary'`：二元算术运算（+ - * / %），一侧为向量、另一侧为同族标量时保留标量形参；
   * - `readonly number[]`：指定输入端口下标支持原生标量形参（如 mix / select 的 `[2]`）。
   */
  nativeScalarInputs?: 'binary' | readonly number[]
  signatures: readonly MathSignatureSpec[]
}

export function signatureIdOf(inputs: readonly MathInput[], output: MathType): string {
  if (inputs.length > 0 && inputs.every(p => p.type === output)) return output
  return `${inputs.map(p => p.type).join(',')}->${output}`
}

export function intSigs(
  build: (meta: ReturnType<typeof intMeta>, type: IntType) => MathSignatureSpec,
  types: readonly IntType[] = intTypes,
): MathSignatureSpec[] {
  return types.map(type => build(intMeta(type), type))
}

/**
 * 为标量签名列表自动扩展同族 vec2/vec3/vec4 原生向量签名（全部直接走 WGSL 原生向量运算，无逐分量展开）。
 * 标量签名排在前，向量签名排在后，保证默认优先标量。
 */
export function vectorizeSignatures(
  scalars: readonly MathSignatureSpec[],
  fixedScalarInputs?: readonly number[],
): MathSignatureSpec[] {
  const fixed = new Set(fixedScalarInputs ?? [])
  const vectors: MathSignatureSpec[] = []
  for (const base of scalars) {
    for (const size of widths) {
      const inputs = base.inputs.map((input, index) =>
        fixed.has(index)
          ? input
          : arg(input.key, vectorTypes[laneType(input.type)][size], input.defaults[0]!, input.label, input.description),
      )
      const output = vectorTypes[laneType(base.output)][size]
      vectors.push({
        inputs,
        output,
        wgsl: base.wgsl,
        ...(base.wgslBody !== undefined ? { wgslBody: base.wgslBody } : {}),
      })
    }
  }
  return [...scalars, ...vectors]
}

const mathInputDescriptions: Record<string, Record<string, string>> = {
  add: { a: '参与相加的第一个操作数', b: '参与相加的第二个操作数' },
  subtract: { a: '被减数', b: '减数' },
  product: { a: '参与相乘的左操作数', b: '参与相乘的右操作数' },
  divide: { a: '被除数', b: '除数（浮点为零时结果为 0）' },
  min: { a: '参与比较的第一个值', b: '参与比较的第二个值' },
  max: { a: '参与比较的第一个值', b: '参与比较的第二个值' },
  sin: { a: '输入的弧度角' },
  cos: { a: '输入的弧度角' },
  fract: { a: '待提取小数部分的输入值' },
  abs: { a: '待取绝对值的输入值' },
  'wgsl.remainder': { a: '被除数', b: '用于取余的除数' },
  'wgsl.fma': { a: '乘加运算的第一个乘数', b: '乘加运算的第二个乘数', c: '乘积后叠加的加数' },
  'wgsl.negate': { a: '待取反的输入值' },
  'wgsl.sign': { a: '待提取符号（-1 / 0 / 1）的输入值' },
  'wgsl.pow': { a: '幂运算的底数', b: '幂运算的指数' },
  'wgsl.atan2': { a: '纵坐标分量 Y', b: '横坐标分量 X' },
  'wgsl.tan': { a: '输入的弧度角' },
  'wgsl.sinh': { a: '输入的双曲角（弧度）' },
  'wgsl.cosh': { a: '输入的双曲角（弧度）' },
  'wgsl.tanh': { a: '输入的双曲角（弧度）' },
  'wgsl.asin': { a: '输入的正弦值（[-1, 1]）' },
  'wgsl.acos': { a: '输入的余弦值（[-1, 1]）' },
  'wgsl.atan': { a: '输入的正切值' },
  'wgsl.asinh': { a: '输入的双曲正弦值' },
  'wgsl.acosh': { a: '输入的双曲余弦值（≥ 1）' },
  'wgsl.atanh': { a: '输入的双曲正切值（(-1, 1)）' },
  'wgsl.degrees': { a: '待转换为角度制的弧度值' },
  'wgsl.radians': { a: '待转换为弧度制的角度值' },
  'wgsl.clamp': { a: '待限制范围的输入值', b: '允许输出的最小下界', c: '允许输出的最大上界' },
  'wgsl.mix': { a: '权重为 0 时的起始值', b: '权重为 1 时的目标值', c: '在起点与终点之间插值的权重' },
  'wgsl.saturate': { a: '待钳制到 [0, 1] 区间的输入值' },
  'wgsl.smoothstep': { a: '平滑过渡开始的起始阈值', b: '平滑过渡结束的目标阈值', c: '待执行平滑插值的采样值' },
  'wgsl.step': { a: '阶跃跳变的比较阈值', b: '与阈值比较的输入值（大于等于阈值输出 1）' },
  'wgsl.select': { a: '条件为假时选用的值', b: '条件为真时选用的值', c: '决定选用前项或后项的布尔条件' },
  'wgsl.ldexp': { a: '浮点尾数部分', b: '以 2 为底的整数幂指数' },
  'wgsl.extractBits': { a: '待提取比特位的源整数', b: '起始比特偏移位置', c: '需要提取的连续比特位数' },
  'wgsl.insertBits': {
    a: '被写入比特位的基准整数',
    b: '提供待插入比特位的源整数',
    c: '插入起始比特偏移位置',
    d: '需要替换的连续比特位数',
  },
  'wgsl.shiftLeft': { a: '待向左移位的整数', b: '左移的比特位数' },
  'wgsl.shiftRight': { a: '待向右移位的整数', b: '右移的比特位数' },
  'wgsl.column': { a: '待提取列向量的源方阵', b: '要提取的列下标（从 0 开始）' },
  'wgsl.element': { a: '待提取分量的源向量', b: '要提取的分量下标（从 0 开始）' },
  'wgsl.determinant': { a: '待计算行列式的源方阵' },
  'wgsl.transpose': { a: '待转置的源方阵' },
  'wgsl.distance': { a: '参与计算距离的第一个点', b: '参与计算距离的第二个点' },
  'wgsl.dot': { a: '参与点积运算的第一个向量', b: '参与点积运算的第二个向量' },
  'wgsl.cross': { a: '参与叉积运算的第一个三维向量', b: '参与叉积运算的第二个三维向量' },
  'wgsl.length': { a: '待计算欧氏长度的源向量' },
  'wgsl.normalize': { a: '待归一化的源向量' },
  'wgsl.faceForward': { a: '待定向调整的法线向量', b: '入射方向向量', c: '用于判定正反面的参考法线' },
  'wgsl.reflect': { a: '入射方向向量', b: '表面法线向量' },
  'wgsl.refract': { a: '入射方向向量', b: '表面法线向量', c: '入射介质与折射介质的折射率之比' },
  'wgsl.splat': { a: '复制到目标向量各分量的标量值' },
  'wgsl.value': { a: '输出的常数值' },
  'wgsl.all': { a: '待判断是否全为真的布尔值或布尔向量' },
  'wgsl.any': { a: '待判断是否存在真值的布尔值或布尔向量' },
}

function resolveMathInputDescription(kind: string, input: MathInput, inputCount: number): string {
  if (input.description) return input.description
  const explicit = mathInputDescriptions[kind]?.[input.key]
  if (explicit) return explicit
  if (/^wgsl\.(eq|notEqual|lessThan|lessEqual|greaterThan|greaterEqual)$/.test(kind)) {
    return input.key === 'a' ? '位于比较运算符左侧的值' : '位于比较运算符右侧的值'
  }
  if (/^wgsl\.pack/.test(kind)) return '待压缩打包的源向量'
  if (/^wgsl\.unpack/.test(kind)) return '待解包的 32 位无符号整数'
  if (/^wgsl\.(cast|bitcast)/.test(kind)) return '待执行类型转换的源值'
  if (inputCount === 1) return '待参与运算的输入值'
  const ordinal: Record<string, string> = { a: '第一个', b: '第二个', c: '第三个', d: '第四个' }
  return `参与运算的${ordinal[input.key] ?? ''}操作数`
}

function mathParamSpec(kind: string, input: MathInput, inputCount: number): ParamSpec {
  const { key, label, type, defaults } = input
  const description = resolveMathInputDescription(kind, input, inputCount)
  if (!isScalarType(type)) return tupleParam(key, label, type, defaults.slice(), description)
  if (type === 'bool') return rangeParam(key, label, defaults[0]!, 0, 1, 1, { valueType: type, description })
  return rangeParam(key, label, defaults[0]!, type === 'uint' ? 0 : -10, 10, laneType(type) === 'scalar' ? 0.01 : 1, {
    valueType: type,
    softRange: true,
    description,
  })
}

function libraryCategory(name: string, origin: string, kind: string): string {
  if (origin === packingMathGroup) return origin
  if (origin === matrixMathGroup) return origin
  if (
    [
      'sin',
      'cos',
      'tan',
      'asin',
      'acos',
      'atan',
      'atan2',
      'sinh',
      'cosh',
      'tanh',
      'asinh',
      'acosh',
      'atanh',
      'radians',
      'degrees',
    ].includes(name)
  )
    return '三角与角度'
  if (['exp', 'exp2', 'log', 'log2', 'pow', 'sqrt', 'inverseSqrt'].includes(name)) return '指数与对数'
  if (['clamp', 'min', 'max', 'mix', 'saturate', 'step', 'smoothstep'].includes(name)) return '范围与插值'
  if (
    ['ceil', 'floor', 'trunc', 'round', 'fract', 'ldexp', 'quantizeToF16'].includes(name) ||
    /^(frexp|modf)/.test(name)
  )
    return '取整与分解'
  if (
    ['==', '!=', '<', '<=', '>', '>=', '!', '&&', '||', 'select', 'all', 'any'].includes(name) ||
    (kind.includes('Bool') && ['&', '|'].includes(name))
  )
    return '比较与逻辑'
  if (['&', '|', '~', '^', '<<', '>>'].includes(name) || /Bit|Zeros|dot4/.test(name)) return '整数与位运算'
  if (
    [
      'dot',
      'length',
      'distance',
      'cross',
      'normalize',
      'reflect',
      'refract',
      'faceForward',
      'Index',
    ].includes(name)
  )
    return '向量与几何'
  if (/^(vec|mat|[iuf]32|bool|bitcast|cast|splat|value)/i.test(name) || /^(cast|bitcast|splat|value)/.test(kind.replace(/^wgsl\./, '')))
    return '构造与转换'
  return '算术'
}

// 缓存编译期按实际参数类型构造的 MathSpec，确保 gpu/mathGPU 的 WeakMap 复用原生 wgslFn。
const compiledSpecCache = new Map<string, MathSpec>()

function resolveMathSpec(
  nodeSpec: PolymorphicMathSpec,
  sigId: string,
  mathSig: MathSignatureSpec,
  effectiveInputs: MathInput[],
): MathSpec {
  const inputTypes = effectiveInputs.map(p => p.type)
  const key = `${nodeSpec.kind}|${sigId}|${inputTypes.join(',')}`
  let cached = compiledSpecCache.get(key)
  if (!cached) {
    const emitted =
      typeof mathSig.wgsl === 'function'
        ? mathSig.wgsl({
            inputTypes,
            outputType: mathSig.output,
            inWgsl: inputTypes.map(typeName),
            outWgsl: typeName(mathSig.output),
          })
        : mathSig.wgsl
    const wgslCode = typeof emitted === 'string' ? emitted : emitted.wgsl
    const wgslBody = typeof emitted === 'string' ? mathSig.wgslBody : (emitted.wgslBody ?? mathSig.wgslBody)
    cached = op(
      key,
      nodeSpec.label,
      nodeSpec.name,
      nodeSpec.group,
      effectiveInputs,
      mathSig.output,
      wgslCode,
      { wgslBody },
    )
    compiledSpecCache.set(key, cached)
  }
  return cached
}

/**
 * 定义单个多态 WGSL 数学节点（一个概念节点对应唯一 kind，全部重载签名内聚于 signatures 中）。
 */
export function defineMathNode(spec: PolymorphicMathSpec): NodeDefinition {
  const libraryName = spec.libraryName ?? spec.name
  const libraryGroup = spec.libraryGroup ?? libraryCategory(libraryName, spec.group, spec.kind)
  const sigMap = new Map<string, MathSignatureSpec>()
  const signatures: SignatureSpec[] = spec.signatures.map(sig => {
    const id = sig.id ?? signatureIdOf(sig.inputs, sig.output)
    if (sigMap.has(id)) throw new Error(`节点 ${spec.kind} 存在重复签名 ${id}`)
    sigMap.set(id, sig)
    return {
      id,
      label: sig.label,
      en: sig.en,
      inputs: sig.inputs.map(({ key, label, type }) => ({ key, label, type })),
      output: sig.output,
      params: sig.inputs.map(input => mathParamSpec(spec.kind, input, sig.inputs.length)),
    }
  })

  const compile: NodeCompiler = ({ signature, ops, inputs }) => {
    const mathSig = sigMap.get(signature.id)!
    const effectiveInputs: MathInput[] = mathSig.inputs.map((param, idx) => {
      const incoming = inputs.sourceType(param.key)
      if (!incoming || incoming === param.type) return param
      if (laneCount(incoming) !== 1 || laneCount(param.type) <= 1 || laneType(incoming) !== laneType(param.type)) {
        return param
      }
      // WGSL 原生支持向量-标量直算时保留标量形参；否则由 inputs.typed 自动广播成同维向量。
      let useNativeScalar = false
      if (spec.nativeScalarInputs === 'binary') {
        useNativeScalar = mathSig.inputs.some(
          (other, j) => j !== idx && laneCount(inputs.sourceType(other.key) ?? other.type) > 1,
        )
      } else if (Array.isArray(spec.nativeScalarInputs)) {
        useNativeScalar = spec.nativeScalarInputs.includes(idx)
      }
      return useNativeScalar ? { ...param, type: incoming, defaults: [param.defaults[0] ?? 0] } : param
    })

    const runtimeSpec = resolveMathSpec(spec, signature.id, mathSig, effectiveInputs)
    const args = effectiveInputs.map(p => inputs.typed(p.key, p.type, p.defaults))
    return ops.math(runtimeSpec, args)
  }

  return defineNode({
    kind: spec.kind,
    label: spec.label,
    en: spec.en ?? spec.name,
    group: spec.group,
    color: spec.color ?? '#aa9fd1',
    icon: spec.icon ?? 'math',
    description: spec.description,
    formula: spec.formula,
    signatures,
    overloadable: spec.overloadable ?? signatures.length > 1,
    broadcast: spec.broadcast,
    readout: true,
    library: {
      name: libraryName,
      group: libraryGroup,
      ...(spec.component ? { component: true } : {}),
      ...(spec.quickSearch === false ? { quickSearch: false } : {}),
      search: [...(spec.search ?? [libraryGroup, spec.group]), spec.name],
    },
    compile,
  })
}
