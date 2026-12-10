import { components, typeName } from '../math/types'
import { cloneParamValue } from './define'
import { allNodes } from './nodes'
import type {
  GNode,
  Graph,
  InputPort,
  Kind,
  NodeDefinition,
  NodeSignature,
  OutputPort,
  Param,
  Params,
  PortType,
} from './types'

export const componentKeys: readonly string[] = components
export const nodeDefinitions: readonly NodeDefinition[] = allNodes

export const catalog: Record<Kind, NodeDefinition> = Object.create(null)
for (const definition of nodeDefinitions) {
  if (Object.hasOwn(catalog, definition.kind)) {
    throw new Error(`重复注册节点类型 ${definition.kind}`)
  }
  catalog[definition.kind] = definition
}

export const nodeKinds: Kind[] = nodeDefinitions.map(def => def.kind)

export function isKind(value: unknown): value is Kind {
  return typeof value === 'string' && Object.hasOwn(catalog, value)
}

export function definitionOf(kind: Kind): NodeDefinition {
  const definition = catalog[kind]
  if (!definition) throw new Error(`未知节点类型 ${kind}`)
  return definition
}

export function signatureOf(kind: Kind, signatureId?: string): NodeSignature {
  const def = definitionOf(kind)
  if (!signatureId) return def.signatures[0]!
  return def.signatures.find(s => s.id === signatureId) ?? def.signatures[0]!
}

export function hasSignature(kind: Kind, signatureId: string): boolean {
  return isKind(kind) && definitionOf(kind).signatures.some(s => s.id === signatureId)
}

export type NodeRef = {
  kind: Kind
  signature?: string | undefined
}

export function nodeSignature(node: NodeRef): NodeSignature {
  return signatureOf(node.kind, node.signature)
}

export function inputsOf(node: NodeRef): InputPort[] {
  return nodeSignature(node).inputs
}

export function outputsOf(node: NodeRef): OutputPort[] {
  return nodeSignature(node).outputs
}

export function paramsOf(node: NodeRef): Param[] {
  return nodeSignature(node).params
}

export function nodeLabel(node: NodeRef): string {
  return nodeSignature(node).label ?? definitionOf(node.kind).label
}

export function nodeEn(node: NodeRef): string {
  return nodeSignature(node).en ?? definitionOf(node.kind).en
}

export function defaultsOf(kind: Kind, signatureId?: string): Readonly<Params> {
  return signatureOf(kind, signatureId).defaults
}

export function defaultParams(kind: Kind, signatureId?: string): Params {
  // 每个实例独立持有向量和矩阵，编辑分量时不会修改目录或其他实例。
  return Object.fromEntries(
    Object.entries(defaultsOf(kind, signatureId)).map(([key, value]) => [key, cloneParamValue(value)]),
  )
}

export function makeNode(kind: Kind, x: number, y: number, signature?: string): GNode {
  const suffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  const def = definitionOf(kind)
  const resolvedSig = signature ? signatureOf(kind, signature) : def.signatures[0]!
  const keepSig = resolvedSig.id !== def.signatures[0]!.id
  return {
    id: `${kind}-${suffix}`,
    kind,
    ...(keepSig ? { signature: resolvedSig.id } : {}),
    x,
    y,
    params: defaultParams(kind, resolvedSig.id),
  }
}

export function outputPorts(kind: Kind, signatureId?: string): OutputPort[] {
  return signatureOf(kind, signatureId).outputs
}

export function outputTypeOf(node: NodeRef | undefined, output?: string): PortType | null {
  return node ? (outputsOf(node).find(port => port.key === output)?.type ?? null) : null
}

export function isPreviewEnabled(node: GNode): boolean {
  return node.preview ?? Boolean(definitionOf(node.kind).defaultPreview)
}

export function formatSignature(sig: Pick<NodeSignature, 'inputs' | 'outputs'>): string {
  const result =
    sig.outputs.length > 1
      ? '(' + sig.outputs.map(p => p.label + ' ' + typeName(p.type)).join(', ') + ')'
      : sig.outputs[0]
        ? typeName(sig.outputs[0].type)
        : 'void'
  return '(' + sig.inputs.map(p => typeName(p.type)).join(', ') + ') → ' + result
}

export function defaultGraph(): Graph {
  const initial = (kind: Kind, x: number, y: number, overrides?: Params): GNode => ({
    id: `${kind}-1`,
    kind,
    x,
    y,
    params: { ...defaultParams(kind), ...overrides },
  })
  return {
    nodes: [
      initial('uv', 0, 20),
      initial('transformMatrix', 0, 150, { scale: [5, 5] }),
      initial('transform', 240, 40),
      initial('simplexNoise', 490, 24),
      initial('ramp', 750, 24, { contrast: 1.2 }),
      initial('output', 1010, 44),
    ],
    edges: [
      { from: 'uv-1', to: 'transform-1', input: 'coord' },
      { from: 'transformMatrix-1', to: 'transform-1', input: 'matrix' },
      { from: 'transform-1', to: 'simplexNoise-1', input: 'coord' },
      { from: 'simplexNoise-1', to: 'ramp-1', input: 'factor' },
      { from: 'ramp-1', to: 'output-1', input: 'surface' },
    ],
  }
}
