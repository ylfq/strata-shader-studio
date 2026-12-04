import { mathSpecs, type MathKind } from '../math/registry'
import { components, isScalarType, laneCount, laneType, type MathInput, type MathType } from '../math/types'
import { builtins, builtinDefaults, range } from './builtins'
import {
  splitInputs,
  type GNode,
  type Graph,
  type Kind,
  type NodeDefinition,
  type OutputPort,
  type Param,
  type Params,
  type PortType,
  type SplitKind,
} from './types'

export const componentKeys: readonly string[] = components
export function isSplit(kind: Kind): kind is SplitKind {
  return Object.hasOwn(splitInputs, kind)
}

function mathParam({ key, label, type }: MathInput): Param {
  if (!isScalarType(type)) return { key, label, type: 'tuple', valueType: type }
  if (type === 'bool') return { ...range(key, label, 0, 1, 1), valueType: type }
  return {
    ...range(key, label, type === 'uint' ? 0 : -10, 10, laneType(type) === 'scalar' ? 0.01 : 1),
    valueType: type,
    softRange: true,
  }
}

function inputType(param: Param): MathType {
  return param.type === 'color' ? 'color' : (param.valueType ?? 'scalar')
}

// 保留显式端口的标签与顺序。其余参数按键补成输入端口，连线时覆盖本地值。
function withParameterPorts(definition: NodeDefinition): NodeDefinition {
  const existing = new Set(definition.inputs.map(port => port.key))
  const extra = definition.params
    .filter(p => !existing.has(p.key))
    .map(p => ({ key: p.key, label: p.label, type: inputType(p) }))
  return { ...definition, inputs: [...definition.inputs, ...extra] }
}

function splitDefinition(kind: SplitKind): NodeDefinition {
  const type = splitInputs[kind]
  const name = kind.slice(6).replace(/^([iub]?)vec/, (_, prefix: string) => prefix.toUpperCase() + 'Vec')
  return {
    label: '拆分 ' + name,
    en: 'Split ' + name,
    group: '组合与拆分',
    color: '#aa9fd1',
    inputs: [{ key: 'a', label: '向量', type }],
    output: null,
    params: [{ key: 'a', label: '向量', type: 'tuple', valueType: type }],
  }
}

// 两个表从同一份拆分类型清单生成。Object.fromEntries 会丢失键的字面量联合。
const splits = Object.keys(splitInputs) as SplitKind[]
const splitNodes = Object.fromEntries(splits.map(kind => [kind, splitDefinition(kind)])) as Record<
  SplitKind,
  NodeDefinition
>
const splitDefaults = Object.fromEntries(
  splits.map(kind => [kind, { a: Array<number>(laneCount(splitInputs[kind])).fill(0) }])
) as Record<SplitKind, { a: number[] }>

export const catalog: Record<Kind, NodeDefinition> = { ...splitNodes, ...builtins }
const defaults: Record<Kind, Params> = { ...splitDefaults, ...builtinDefaults }
for (const spec of mathSpecs) {
  const kind: MathKind = `wgsl.${spec.id}`
  catalog[kind] = {
    label: spec.label,
    en: spec.name,
    group: spec.group,
    color: '#aa9fd1',
    inputs: spec.inputs.map(({ key, label, type }) => ({ key, label, type })),
    output: spec.output,
    params: spec.inputs.map(mathParam),
  }
  defaults[kind] = Object.fromEntries(
    spec.inputs.map(input => [
      input.key,
      laneCount(input.type) === 1 ? input.defaults[0]! : input.defaults.slice(),
    ])
  )
}

// WGSL 标识在运行时注册。模板字符串类型只能约束前缀，跨文档边界还需检查实际条目。
export function isKind(value: unknown): value is Kind {
  return typeof value === 'string' && Object.hasOwn(catalog, value)
}

export function definitionOf(kind: Kind): NodeDefinition {
  const definition = catalog[kind]
  if (!definition) throw new Error(`未知节点类型 ${kind}`)
  return definition
}

export function defaultsOf(kind: Kind): Readonly<Params> {
  const values = defaults[kind]
  if (!values) throw new Error(`缺少节点默认参数 ${kind}`)
  return values
}

/** 普通函数仅注册默认输出。拆分节点把同一个向量的各分量暴露为命名端口。 */
const outputsByKind = new Map<Kind, OutputPort[]>()
export const nodeKinds = Object.keys(catalog) as Kind[]
for (const kind of nodeKinds) {
  const definition = withParameterPorts(definitionOf(kind))
  catalog[kind] = definition
  if (isSplit(kind)) {
    const type = splitInputs[kind]
    outputsByKind.set(
      kind,
      componentKeys
        .slice(0, laneCount(type))
        .map(key => ({ key, label: key.toUpperCase(), type: laneType(type) }))
    )
  } else {
    outputsByKind.set(kind, definition.output ? [{ label: '输出', type: definition.output }] : [])
  }
}

export function defaultParams(kind: Kind): Params {
  // 每个实例独立持有向量和矩阵，编辑分量时不会修改目录或其他实例。
  return Object.fromEntries(
    Object.entries(defaultsOf(kind)).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.slice() : value,
    ])
  )
}
export function makeNode(kind: Kind, x: number, y: number): GNode {
  const suffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  return { id: `${kind}-${suffix}`, kind, x, y, params: defaultParams(kind) }
}
export function outputPorts(kind: Kind): OutputPort[] {
  return outputsByKind.get(kind) ?? []
}

export function outputTypeOf(node: GNode | undefined, output?: string): PortType | null {
  return node ? (outputPorts(node.kind).find(port => port.key === output)?.type ?? null) : null
}

const defaultPreviewKinds = new Set<Kind>([
  'marble',
  'wave',
  'noise',
  'perlin',
  'simplex',
  'ridged',
  'voronoi',
  'crackle',
  'white',
  'checker',
])

export function isPreviewEnabled(node: GNode): boolean {
  return node.preview ?? defaultPreviewKinds.has(node.kind)
}

export function defaultGraph(): Graph {
  const initial = (kind: Kind, x: number, y: number): GNode => ({
    id: `${kind}-1`,
    kind,
    x,
    y,
    params: defaultParams(kind),
  })
  return {
    nodes: [
      initial('uv', 0, 12),
      initial('marble', 245, 0),
      initial('ramp', 504, 22),
      initial('output', 30, 282),
    ],
    edges: [
      { from: 'uv-1', to: 'marble-1', input: 'uv' },
      { from: 'marble-1', to: 'ramp-1', input: 'factor' },
      { from: 'ramp-1', to: 'output-1', input: 'surface' },
    ],
  }
}
