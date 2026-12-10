/**
 * 统一的多态节点定义工厂。
 * 接收类 TS 泛型签名方案 `types`，在运行期按需单态化具体签名并做双索引（绑定键 + signatureId）缓存。
 */

import type { MathType, ScalarType } from '../math'
import {
  bindingPivot,
  bitsToDims,
  bitsToScalars,
  canonicalSignatureId,
  enumerateSchemeBindings,
  instantiateClausePorts,
  parseScheme,
  type ConcreteBindings,
  type GenericClause,
  type GenWidth,
  type TypeScheme,
} from '../typesystem'
import type {
  InputPort,
  Kind,
  MonomorphFactory,
  NodeCompiler,
  NodeDefinition,
  NodeLibraryMeta,
  NodeSignature,
  OutputPort,
  PortType,
} from './GraphTypes'
import type { ParamSpec } from './ParamSpecs'
import { buildNodeSignature, synthesizeConcreteScheme, wrapOutputCompiler, type MonomorphSpec } from './SignatureBuilder'

/** 节点定义声明对象（单态节点与多态泛型节点共用此接口）。 */
export interface NodeSpec {
  kind: Kind
  label: string
  en: string
  group: string
  color: string
  description?: string | undefined
  icon?: string | undefined
  /** 类 TS 泛型签名列表或已解析的 `TypeScheme`；省略时由静态 `inputs`/`outputs` 自动合成。 */
  types?: readonly string[] | TypeScheme | undefined
  /** 多态节点签名 ID 风格：`'pivot'` 以主类型作为 ID，`'default'` 为单签名节点。 */
  idStyle?: 'pivot' | 'default' | undefined
  /** 可选默认首态主类型（例如 `wgsl.value` 优先 `int` 以兼容旧存档）。 */
  preferredFirst?: MathType | undefined
  /** 按具体绑定按需构建该实例的端口、参数与编译实现（多态节点提供）。 */
  monomorph?: (info: {
    clause: GenericClause
    bindings: ConcreteBindings
    inputs: readonly { key: string; type: PortType; laneIndex?: number }[]
    outputs: readonly { key?: string; type: PortType; laneIndex?: number }[]
    id: string
    pivot: PortType | undefined
  }) => MonomorphSpec
  /** 单态具体节点可直接声明输入、输出与本地参数。 */
  inputs?: InputPort[] | undefined
  output?: PortType | null | undefined
  outputs?: OutputPort[] | undefined
  params?: ParamSpec[] | undefined
  overloadable?: boolean | undefined
  signatureSelectable?: boolean | undefined
  defaultPreview?: boolean | undefined
  formula?: string | undefined
  spatial?: boolean | ((connectedInputs: ReadonlySet<string>) => boolean) | undefined
  animated?: boolean | undefined
  readout?: boolean | undefined
  previewType?: PortType | undefined
  library?: NodeLibraryMeta | undefined
  /** 是否在编译后用 `ops.let` 绑定中间变量供多路下游共享求值结果。 */
  wrapOutput?: boolean | undefined
  compile: NodeCompiler
}

/** 生成具体绑定表的稳定缓存键，用于 `byBindingKey` 快速命中。 */
function bindingCacheKey(bindings: ConcreteBindings): string {
  const parts: string[] = [String(bindings.clauseIndex)]
  for (const [k, v] of bindings.dims) parts.push(`${k}=${v}`)
  for (const [k, v] of bindings.scalars) parts.push(`${k}=${v}`)
  return parts.join('|')
}

/** 计算类型方案的默认首态绑定（若声明 `preferredFirst` 则匹配对应主类型，否则取首条子句各参数首取值）。 */
function computeDefaultBindings(scheme: TypeScheme): ConcreteBindings {
  if (scheme.preferredFirst) {
    for (const b of enumerateSchemeBindings(scheme)) {
      const clause = scheme.clauses[b.clauseIndex]!
      const ports = instantiateClausePorts(clause, b)
      const pivot = bindingPivot(clause, b, ports.inputs, ports.outputs)
      if (pivot === scheme.preferredFirst) return b
    }
  }
  const clause = scheme.clauses[0]!
  const dims = new Map<string, GenWidth>()
  const scalars = new Map<string, ScalarType>()
  for (const tp of clause.typeParams) {
    if (tp.paramKind === 'dim') dims.set(tp.name, bitsToDims(tp.mask)[0] ?? 2)
    else scalars.set(tp.name, bitsToScalars(tp.mask)[0] ?? 'scalar')
  }
  return { clauseIndex: 0, dims, scalars }
}

/**
 * 统一的节点定义入口。
 * 直接接收类 TS 泛型签名方案 `types`，按需单态化并缓存，不再在启动期预展开所有具体重载。
 */
export function defineNode(spec: NodeSpec): NodeDefinition {
  const scheme: TypeScheme = !spec.types
    ? synthesizeConcreteScheme(spec)
    : Array.isArray(spec.types)
      ? parseScheme(spec.types, spec.preferredFirst)
      : (spec.types as TypeScheme)

  const isPolymorphic = scheme.clauses.length > 1 || scheme.clauses.some(c => c.typeParams.length > 0)
  const byBindingKey = new Map<string, NodeSignature>()
  const bySignatureId = new Map<string, NodeSignature>()
  let selectableCache: readonly NodeSignature[] | null = null

  const factory: MonomorphFactory = (clause, bindings, ports, id, pivot) => {
    if (spec.monomorph) {
      const m = spec.monomorph({ clause, bindings, inputs: ports.inputs, outputs: ports.outputs, id, pivot })
      return buildNodeSignature(id, bindings, pivot, m, spec.wrapOutput)
    }
    return buildNodeSignature(
      id,
      bindings,
      pivot,
      {
        inputs: spec.inputs,
        output: spec.output,
        outputs: spec.outputs,
        params: spec.params,
        previewType: spec.previewType,
      },
      spec.wrapOutput,
    )
  }

  /** 按具体绑定按需构造并缓存 `NodeSignature`。 */
  function instantiate(bindings: ConcreteBindings): NodeSignature {
    const bKey = bindingCacheKey(bindings)
    const cached = byBindingKey.get(bKey)
    if (cached) return cached

    const clause = scheme.clauses[bindings.clauseIndex] ?? scheme.clauses[0]!
    const ports = instantiateClausePorts(clause, bindings)
    const pivot = bindingPivot(clause, bindings, ports.inputs, ports.outputs)
    const id = canonicalSignatureId(clause, scheme.clauses.length, ports.inputs, ports.outputs, pivot, spec.idStyle)
    const built = factory(clause, bindings, ports, id, pivot)
    byBindingKey.set(bKey, built)
    if (!bySignatureId.has(id)) bySignatureId.set(id, built)
    return built
  }

  const defaultBindings = computeDefaultBindings(scheme)
  const defaultSignature = instantiate(defaultBindings)

  /** 按持久化 `signatureId` 查找或按需实例化签名（加载历史文档或切换签名时触发）。 */
  function resolveSignature(signatureId?: string): NodeSignature | null {
    if (!signatureId || signatureId === defaultSignature.id) return defaultSignature
    const cached = bySignatureId.get(signatureId)
    if (cached) return cached
    if (!isPolymorphic) return null

    for (const b of enumerateSchemeBindings(scheme)) {
      const clause = scheme.clauses[b.clauseIndex]!
      const ports = instantiateClausePorts(clause, b)
      const pivot = bindingPivot(clause, b, ports.inputs, ports.outputs)
      const id = canonicalSignatureId(clause, scheme.clauses.length, ports.inputs, ports.outputs, pivot, spec.idStyle)
      if (id === signatureId) return instantiate(b)
    }
    return null
  }

  /** 按需枚举并缓存可供属性面板手动切换的全部不重复具体签名（默认签名置首）。 */
  function selectableSignatures(): readonly NodeSignature[] {
    if (selectableCache) return selectableCache
    if (!isPolymorphic) {
      selectableCache = [defaultSignature]
      return selectableCache
    }
    const seen = new Set<string>()
    const list: NodeSignature[] = []
    seen.add(defaultSignature.id)
    list.push(defaultSignature)
    for (const b of enumerateSchemeBindings(scheme)) {
      const sig = instantiate(b)
      if (!seen.has(sig.id)) {
        seen.add(sig.id)
        list.push(sig)
      }
    }
    selectableCache = list
    return selectableCache
  }

  const compile: NodeCompiler = spec.wrapOutput ? wrapOutputCompiler(spec.compile) : spec.compile

  return {
    kind: spec.kind,
    label: spec.label,
    en: spec.en,
    group: spec.group,
    color: spec.color,
    ...(spec.description !== undefined ? { description: spec.description } : {}),
    ...(spec.icon !== undefined ? { icon: spec.icon } : {}),
    scheme,
    defaultSignature,
    inputs: defaultSignature.inputs,
    outputs: defaultSignature.outputs,
    output: defaultSignature.output,
    params: defaultSignature.params,
    defaults: defaultSignature.defaults,
    isPolymorphic,
    overloadable: spec.overloadable ?? isPolymorphic,
    ...(spec.signatureSelectable ? { signatureSelectable: true } : {}),
    ...(spec.defaultPreview ? { defaultPreview: true } : {}),
    ...(spec.formula !== undefined ? { formula: spec.formula } : {}),
    ...(spec.spatial !== undefined ? { spatial: spec.spatial } : {}),
    ...(spec.animated ? { animated: true } : {}),
    ...(spec.readout ? { readout: true } : {}),
    ...(spec.previewType !== undefined ? { previewType: spec.previewType } : {}),
    ...(spec.library !== undefined ? { library: spec.library } : {}),
    instantiate,
    resolveSignature,
    selectableSignatures,
    compile,
  }
}
