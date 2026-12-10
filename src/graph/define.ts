import type { MathType, MatrixType, VectorType } from '../math/types'
import { isSplitOutput } from './compile/operations'
import type {
  ColorParam,
  InputPort,
  Kind,
  NodeCompiler,
  NodeDefinition,
  NodeLibraryMeta,
  NodeSignature,
  OutputPort,
  Param,
  Params,
  ParamValue,
  PortType,
  RangeParam,
  TupleParam,
} from './types'

export type ParamSpec =
  | (RangeParam & { default: number })
  | (ColorParam & { default: string })
  | (TupleParam & { default: number[] })

export const rangeParam = (
  key: string,
  label: string,
  initial: number,
  min: number,
  max: number,
  step = 0.01,
  options?: Pick<RangeParam, 'valueType' | 'softRange' | 'description'>,
): ParamSpec => ({
  key,
  label,
  type: 'range',
  min,
  max,
  step,
  ...options,
  default: initial,
})

export const scalarParam = (
  key: string,
  label: string,
  initial: number,
  min = -10,
  max = 10,
  description?: string,
): ParamSpec => rangeParam(key, label, initial, min, max, 0.01, { softRange: true, description })

export const colorParam = (key: string, label: string, initial: string, description?: string): ParamSpec => ({
  key,
  label,
  type: 'color',
  ...(description !== undefined ? { description } : {}),
  default: initial,
})

export const tupleParam = (
  key: string,
  label: string,
  valueType: VectorType | MatrixType,
  initial: number[],
  description?: string,
): ParamSpec => ({
  key,
  label,
  type: 'tuple',
  valueType,
  ...(description !== undefined ? { description } : {}),
  default: initial,
})

export interface SignatureSpec {
  id: string
  label?: string | undefined
  en?: string | undefined
  inputs?: InputPort[] | undefined
  output?: PortType | null | undefined
  outputs?: OutputPort[] | undefined
  params?: ParamSpec[] | undefined
  previewType?: PortType | undefined
  compile?: NodeCompiler | undefined
}

export interface NodeSpec {
  kind: Kind
  label: string
  en: string
  group: string
  color: string
  description?: string | undefined
  icon?: string | undefined
  inputs?: InputPort[] | undefined
  output?: PortType | null | undefined
  outputs?: OutputPort[] | undefined
  params?: ParamSpec[] | undefined
  /** 多态节点的全部具体签名；省略时由上面的 inputs/output/params 自动构成单一签名。 */
  signatures?: readonly SignatureSpec[] | undefined
  /** 多签名节点是否启用连线自动重载（默认：signatures.length > 1 时为 true）。 */
  overloadable?: boolean | undefined
  /** 是否在右侧属性面板展示目标类型切换下拉框。 */
  signatureSelectable?: boolean | undefined
  /** 是否允许同标量族的标量自动广播到向量输入端口。 */
  broadcast?: boolean | undefined
  defaultPreview?: boolean | undefined
  formula?: string | undefined
  spatial?: boolean | ((connectedInputs: ReadonlySet<string>) => boolean) | undefined
  animated?: boolean | undefined
  readout?: boolean | undefined
  previewType?: PortType | undefined
  library?: NodeLibraryMeta | undefined
  /** 是否在编译后使用 ops.let 绑定中间变量，供多个下游复用求值结果。 */
  wrapOutput?: boolean | undefined
  compile: NodeCompiler
}

function inputTypeOf(param: Param): MathType {
  return param.type === 'color' ? 'color' : (param.valueType ?? 'scalar')
}

function wrapCompile(raw: NodeCompiler): NodeCompiler {
  return ctx => {
    const out = raw(ctx)
    return isSplitOutput(out) ? out : ctx.ops.let(out)
  }
}

function buildSignature(spec: SignatureSpec, wrapOutput?: boolean): NodeSignature {
  const params: Param[] = []
  const defaults: Params = {}
  for (const field of spec.params ?? []) {
    const { default: initial, ...param } = field
    params.push(param)
    defaults[param.key] = Array.isArray(initial) ? initial.slice() : initial
  }

  const baseInputs = spec.inputs ?? []
  const existing = new Set(baseInputs.map(port => port.key))
  const extraInputs = params
    .filter(p => !existing.has(p.key))
    .map(p => ({ key: p.key, label: p.label, type: inputTypeOf(p) }))
  const inputs = [...baseInputs, ...extraInputs]

  let outputs: OutputPort[]
  let output: PortType | null
  if (spec.outputs) {
    outputs = spec.outputs
    output = null
  } else if (spec.output) {
    outputs = [{ label: '输出', type: spec.output }]
    output = spec.output
  } else {
    outputs = []
    output = null
  }

  const compile = spec.compile && wrapOutput ? wrapCompile(spec.compile) : spec.compile

  return {
    id: spec.id,
    ...(spec.label !== undefined ? { label: spec.label } : {}),
    ...(spec.en !== undefined ? { en: spec.en } : {}),
    inputs,
    outputs,
    output,
    params,
    defaults,
    ...(spec.previewType !== undefined ? { previewType: spec.previewType } : {}),
    ...(compile !== undefined ? { compile } : {}),
  }
}

/**
 * 统一的节点定义入口。
 * 支持单签名节点与多签名多态节点，自动规范化输入端口、输出端口与参数默认值。
 */
export function defineNode(spec: NodeSpec): NodeDefinition {
  const signatures: NodeSignature[] = spec.signatures?.length
    ? spec.signatures.map(sig => buildSignature(sig, spec.wrapOutput))
    : [
        buildSignature(
          {
            id: 'default',
            inputs: spec.inputs,
            output: spec.output,
            outputs: spec.outputs,
            params: spec.params,
            previewType: spec.previewType,
          },
          spec.wrapOutput,
        ),
      ]

  const primary = signatures[0]!
  const compile: NodeCompiler = spec.wrapOutput ? wrapCompile(spec.compile) : spec.compile

  return {
    kind: spec.kind,
    label: spec.label,
    en: spec.en,
    group: spec.group,
    color: spec.color,
    ...(spec.description !== undefined ? { description: spec.description } : {}),
    ...(spec.icon !== undefined ? { icon: spec.icon } : {}),
    inputs: primary.inputs,
    outputs: primary.outputs,
    output: primary.output,
    params: primary.params,
    defaults: primary.defaults,
    signatures,
    overloadable: spec.overloadable ?? signatures.length > 1,
    ...(spec.signatureSelectable ? { signatureSelectable: true } : {}),
    ...(spec.broadcast ? { broadcast: true } : {}),
    ...(spec.defaultPreview ? { defaultPreview: true } : {}),
    ...(spec.formula !== undefined ? { formula: spec.formula } : {}),
    ...(spec.spatial !== undefined ? { spatial: spec.spatial } : {}),
    ...(spec.animated ? { animated: true } : {}),
    ...(spec.readout ? { readout: true } : {}),
    ...(spec.previewType !== undefined ? { previewType: spec.previewType } : {}),
    ...(spec.library !== undefined ? { library: spec.library } : {}),
    compile,
  }
}

export function cloneParamValue(value: ParamValue): ParamValue {
  return Array.isArray(value) ? value.slice() : value
}
