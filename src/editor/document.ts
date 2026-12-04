import {
  isKind,
  definitionOf,
  overloadKinds,
  resolveGraph,
  type Edge,
  type GNode,
  type Graph,
  type Kind,
  type Param,
  type ParamValue,
} from '../graph'
import { laneCount, validLane } from '../math/types'
import { presets, type PresetId } from './presets'

/** 存盘只包含用户输入。推断结果、当前选择、播放位置和撤销栈由编辑器维护。 */
export interface DocumentState {
  name: string
  preset: PresetId
  graph: Graph
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validParam(param: Param, value: unknown): value is ParamValue {
  switch (param.type) {
    case 'color':
      return typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)
    case 'tuple':
      return (
        Array.isArray(value) &&
        value.length === laneCount(param.valueType) &&
        value.every((lane) => validLane(lane, param.valueType))
      )
    case 'range':
      return (
        validLane(value, param.valueType ?? 'scalar') &&
        (param.softRange === true || (value >= param.min && value <= param.max))
      )
  }
}

/** 默认签名保存完整参数。其他签名只保存用户实际改过的字段。 */
function validOverrides(base: Kind, overrides: unknown): boolean {
  if (!isRecord(overrides)) return false
  const variants = overloadKinds(base)
  for (const [kind, values] of Object.entries(overrides)) {
    if (!isKind(kind) || kind === base || !variants.includes(kind) || !isRecord(values)) return false
    for (const [key, value] of Object.entries(values)) {
      const param = definitionOf(kind).params.find((p) => p.key === key)
      if (!param || !validParam(param, value)) return false
    }
  }
  return true
}

function isNode(value: unknown): value is GNode {
  if (!isRecord(value) || !isKind(value.kind) || typeof value.id !== 'string') return false
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return false
  if (value.preview !== undefined && typeof value.preview !== 'boolean') return false
  const params = value.params
  if (!isRecord(params) || !definitionOf(value.kind).params.every((p) => validParam(p, params[p.key])))
    return false
  return value.overloadParams === undefined || validOverrides(value.kind, value.overloadParams)
}

function isEdge(value: unknown): value is Edge {
  return (
    isRecord(value) &&
    typeof value.from === 'string' &&
    typeof value.to === 'string' &&
    typeof value.input === 'string' &&
    (value.output === undefined || typeof value.output === 'string')
  )
}

/** 文件和本地缓存共用同一入口。先校验字段，再按整张图检查端口、重载、重复连接和环。 */
export function isDocument(value: unknown): value is DocumentState {
  if (!isRecord(value) || typeof value.name !== 'string' || !presets.some((p) => p.id === value.preset))
    return false
  if (!isRecord(value.graph)) return false
  const { nodes, edges } = value.graph
  if (!Array.isArray(nodes) || nodes.length > 256 || !nodes.every(isNode)) return false
  if (!Array.isArray(edges) || edges.length > 1024 || !edges.every(isEdge)) return false
  return nodes.filter((n) => n.kind === 'output').length === 1 && resolveGraph({ nodes, edges }) !== null
}

export function parseDocument(text: string): DocumentState {
  const value: unknown = JSON.parse(text)
  if (!isDocument(value)) throw new Error('无效的 Strata 节点图')
  return { name: value.name, preset: value.preset, graph: value.graph }
}

/** 导出文件携带版本号，旧版本地缓存仍可通过相同的字段校验读取。 */
export function serializeDocument(doc: DocumentState): string {
  return JSON.stringify({ version: 1, ...doc }, null, 2)
}
