import {
  catalog,
  defaultParams,
  definitionOf,
  hasSignature,
  isKind,
  resolveGraph,
  signatureOf,
  type Edge,
  type GNode,
  type Graph,
  type Kind,
  type Param,
  type ParamValue,
  type PortType,
} from '../graph'
import { laneCount, validLane, vectorTypes, type ScalarType, type Width } from '../math/types'
import { isShowcaseId, type ShowcaseId } from './showcase'

/** 存盘只包含用户输入。推断结果、当前选择、播放位置和撤销栈由编辑器维护。 */
export interface DocumentState {
  name: string
  preset: ShowcaseId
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
function validOverrides(kind: Kind, baseSignature: string, overrides: unknown): boolean {
  if (!isRecord(overrides)) return false
  const def = definitionOf(kind)
  for (const [sigId, values] of Object.entries(overrides)) {
    if (sigId === baseSignature || !def.signatures.some((s) => s.id === sigId) || !isRecord(values)) return false
    const sig = signatureOf(kind, sigId)
    for (const [key, value] of Object.entries(values)) {
      const param = sig.params.find((p) => p.key === key)
      if (!param || !validParam(param, value)) return false
    }
  }
  return true
}

function isNode(value: unknown): value is GNode {
  if (!isRecord(value) || !isKind(value.kind) || typeof value.id !== 'string') return false
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return false
  if (value.preview !== undefined && typeof value.preview !== 'boolean') return false
  if (value.signature !== undefined && (typeof value.signature !== 'string' || !hasSignature(value.kind, value.signature)))
    return false
  const sig = signatureOf(value.kind, value.signature)
  const params = value.params
  if (!isRecord(params) || !sig.params.every((p) => validParam(p, params[p.key]))) return false
  return value.overloadParams === undefined || validOverrides(value.kind, sig.id, value.overloadParams)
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

const shortTagToType: Record<string, PortType> = {
  vec2: 'uv',
  vec3: 'color',
  vec4: 'vec4',
  ivec2: 'ivec2',
  ivec3: 'ivec3',
  ivec4: 'ivec4',
  uvec2: 'uvec2',
  uvec3: 'uvec3',
  uvec4: 'uvec4',
  bvec2: 'bvec2',
  bvec3: 'bvec3',
  bvec4: 'bvec4',
}

const legacyScalarKindMap: Record<string, Kind> = {
  add: 'add',
  subtract: 'subtract',
  product: 'product',
  divide: 'divide',
  min: 'min',
  max: 'max',
  sin: 'sin',
  cos: 'cos',
  abs: 'abs',
  fract: 'fract',
  mixScalar: 'wgsl.mix',
  selectScalar: 'wgsl.select',
  selectBool: 'wgsl.select',
  andBool: 'wgsl.bitAnd',
  orBool: 'wgsl.bitOr',
  allBool: 'wgsl.all',
  anyBool: 'wgsl.any',
  lengthScalar: 'wgsl.length',
  distanceScalar: 'wgsl.distance',
  crossVec3: 'wgsl.cross',
  valueI32: 'wgsl.value',
  valueU32: 'wgsl.value',
  valueBool: 'wgsl.value',
}

function resolveLegacyKind(legacyKind: string): { kind: Kind; signature?: string } | null {
  if (Object.hasOwn(catalog, legacyKind)) return { kind: legacyKind }

  // 1. split.<tag>
  if (legacyKind.startsWith('split.')) {
    const type = shortTagToType[legacyKind.slice('split.'.length)]
    return type ? { kind: 'split', signature: type } : null
  }
  if (!legacyKind.startsWith('wgsl.')) return null
  const id = legacyKind.slice('wgsl.'.length)

  // 2. make<vec> / make<mat> / makeMatrix / splat<vec>
  const makeVec = id.match(/^make([iub]?vec[234])$/)
  if (makeVec) {
    const type = shortTagToType[makeVec[1]!]
    if (type) return { kind: 'combine', signature: type }
  }
  if (id === 'makeMatrix') return { kind: 'combineMatrix' }
  const makeMat = id.match(/^make(mat[234])$/)
  if (makeMat && hasSignature('combineMatrix', makeMat[1]!))
    return { kind: 'combineMatrix', signature: makeMat[1]! }
  const splat = id.match(/^splat([iub]?vec[234])$/)
  if (splat) {
    const type = shortTagToType[splat[1]!]
    if (type) return { kind: 'wgsl.splat', signature: type }
  }

  // 3. matrix ops (square mat2 / mat3 / mat4) -> add / subtract / product / column / transpose / determinant
  const matAdd = id.match(/^add(mat[234])$/)
  if (matAdd) return { kind: 'add', signature: matAdd[1]! }
  const matSub = id.match(/^sub(mat[234])$/)
  if (matSub) return { kind: 'subtract', signature: matSub[1]! }
  const matSimple = id.match(/^(column|transpose|determinant)(mat[234])$/)
  if (matSimple) {
    const targetKind = 'wgsl.' + matSimple[1]!
    const sig = definitionOf(targetKind).signatures.find((s) => s.inputs[0]?.type === matSimple[2]!)
    return sig ? { kind: targetKind, signature: sig.id } : null
  }
  const matScale = id.match(/^scale(mat[234])$/)
  if (matScale) return { kind: 'product', signature: `${matScale[1]!},scalar->${matScale[1]!}` }
  const scalarMat = id.match(/^scalarTimes(mat[234])$/)
  if (scalarMat) return { kind: 'product', signature: `scalar,${scalarMat[1]!}->${scalarMat[1]!}` }
  const matVec = id.match(/^(mat[234])Transform$/)
  if (matVec) {
    const sig = definitionOf('product').signatures.find((s) => s.inputs[0]?.type === matVec[1]! && s.inputs[1]?.type !== 'scalar' && !s.inputs[1]?.type.startsWith('mat'))
    return sig ? { kind: 'product', signature: sig.id } : null
  }
  const vecMat = id.match(/^transform(mat[234])$/)
  if (vecMat) {
    const sig = definitionOf('product').signatures.find((s) => s.inputs[1]?.type === vecMat[1]! && s.inputs[0]?.type !== 'scalar' && !s.inputs[0]?.type.startsWith('mat'))
    return sig ? { kind: 'product', signature: sig.id } : null
  }
  const matTimes = id.match(/^(mat[234])Times(mat[234])$/)
  if (matTimes) {
    const sig = definitionOf('product').signatures.find((s) => s.inputs[0]?.type === matTimes[1]! && s.inputs[1]?.type === matTimes[2]!)
    return sig ? { kind: 'product', signature: sig.id } : null
  }

  // 4. cast / bitcast
  const castMatch = id.match(/^(bitcast|cast)(F32|I32|U32|Bool)To(F32|I32|U32|Bool)(?:Vec([234]))?$/)
  if (castMatch) {
    const targetKind = `wgsl.${castMatch[1]!}${castMatch[3]!}`
    if (!isKind(targetKind)) return null
    const tagToFamily: Record<string, ScalarType> = { F32: 'scalar', I32: 'int', U32: 'uint', Bool: 'bool' }
    const fromFamily = tagToFamily[castMatch[2]!]!
    const width = castMatch[4] ? (Number(castMatch[4]) as Width) : undefined
    const fromType = width ? vectorTypes[fromFamily][width] : fromFamily
    const sig = definitionOf(targetKind).signatures.find((s) => s.inputs[0]?.type === fromType)
    return sig ? { kind: targetKind, signature: sig.id } : { kind: targetKind }
  }

  // 5. element<tag> / dot<tag>
  const vecFamilyOp = id.match(/^(element|dot)([iub]?vec[234])$/)
  if (vecFamilyOp) {
    const targetKind = 'wgsl.' + vecFamilyOp[1]!
    const type = shortTagToType[vecFamilyOp[2]!]
    const sig = type ? definitionOf(targetKind).signatures.find((s) => s.inputs[0]?.type === type) : undefined
    return sig ? { kind: targetKind, signature: sig.id } : { kind: targetKind }
  }

  // 6. generic lifted / typed ops: <base>(I32|U32|Bool|Scalar)?(Vec[234])?(ScalarLeft|ScalarRight|ScalarControl)?
  const lifted = id.match(
    /^([a-zA-Z0-9]+?)(I32|U32|Bool|Scalar)?(?:Vec([234]))?(?:ScalarLeft|ScalarRight|ScalarControl)?$/,
  )
  if (!lifted) return null
  const [, rawBase, scalarTag, vecWidth] = lifted
  const fullScalar = rawBase! + (scalarTag ?? '')
  const targetKind =
    legacyScalarKindMap[fullScalar] ??
    legacyScalarKindMap[rawBase!] ??
    (isKind('wgsl.' + rawBase!) ? 'wgsl.' + rawBase! : null)
  if (!targetKind || !isKind(targetKind)) return null
  const family: ScalarType =
    scalarTag === 'I32' ? 'int' : scalarTag === 'U32' ? 'uint' : scalarTag === 'Bool' ? 'bool' : 'scalar'
  const inputType: PortType = vecWidth ? vectorTypes[family][Number(vecWidth) as Width] : family
  const sig = definitionOf(targetKind).signatures.find((s) => s.inputs[0]?.type === inputType)
  return sig ? { kind: targetKind, signature: sig.id } : { kind: targetKind }
}

/** 将旧版多 kind 节点存档透明迁移到单 kind 多态节点格式。 */
function migrateNode(raw: unknown): unknown {
  if (!isRecord(raw) || typeof raw.kind !== 'string') return raw
  if (isKind(raw.kind)) return raw
  const mapped = resolveLegacyKind(raw.kind)
  if (!mapped) return raw
  const inheritedSig =
    !mapped.signature && typeof raw.signature === 'string' && hasSignature(mapped.kind, raw.signature)
      ? raw.signature
      : mapped.signature
  const sig = signatureOf(mapped.kind, inheritedSig)
  const fallback = defaultParams(mapped.kind, sig.id)
  const rawParams = isRecord(raw.params) ? raw.params : {}
  const params: Record<string, ParamValue> = {}
  for (const field of sig.params) {
    const existing = rawParams[field.key]
    params[field.key] = validParam(field, existing) ? existing : fallback[field.key]!
  }
  const migrated: Record<string, unknown> = {
    ...raw,
    kind: mapped.kind,
    params,
  }
  if (sig.id !== definitionOf(mapped.kind).signatures[0]!.id) {
    migrated.signature = sig.id
  } else {
    delete migrated.signature
  }
  if (isRecord(raw.overloadParams)) {
    const nextOverrides: Record<string, Record<string, ParamValue>> = {}
    for (const [legacyKey, overrideValues] of Object.entries(raw.overloadParams)) {
      const target = resolveLegacyKind(legacyKey)
      if (!target || target.kind !== mapped.kind || !isRecord(overrideValues)) continue
      const targetSig = signatureOf(mapped.kind, target.signature)
      if (targetSig.id === sig.id) continue
      const validSubset: Record<string, ParamValue> = {}
      for (const [k, v] of Object.entries(overrideValues)) {
        const param = targetSig.params.find((p) => p.key === k)
        if (param && validParam(param, v)) validSubset[k] = v
      }
      if (Object.keys(validSubset).length > 0) nextOverrides[targetSig.id] = validSubset
    }
    if (Object.keys(nextOverrides).length > 0) migrated.overloadParams = nextOverrides
    else delete migrated.overloadParams
  }
  return migrated
}

/** 文件和本地缓存共用同一入口。先校验字段，再按整张图检查端口、重载、重复连接和环。 */
export function isDocument(value: unknown): value is DocumentState {
  if (!isRecord(value) || typeof value.name !== 'string' || !isShowcaseId(value.preset))
    return false
  if (!isRecord(value.graph)) return false
  const { nodes, edges } = value.graph
  if (!Array.isArray(nodes) || nodes.length > 256 || !nodes.every(isNode)) return false
  if (!Array.isArray(edges) || edges.length > 1024 || !edges.every(isEdge)) return false
  return nodes.filter((n) => n.kind === 'output').length === 1 && resolveGraph({ nodes, edges }) !== null
}

export function parseDocument(text: string): DocumentState {
  const value: unknown = JSON.parse(text)
  if (isRecord(value) && isRecord(value.graph) && Array.isArray(value.graph.nodes)) {
    const legacyVoronoiCellIds = new Set<string>()
    const migratedNodes = value.graph.nodes.map((raw) => {
      if (isRecord(raw) && raw.kind === 'voronoiCell' && typeof raw.id === 'string') {
        legacyVoronoiCellIds.add(raw.id)
        return { ...raw, kind: 'voronoiNoise' }
      }
      return migrateNode(raw)
    })
    const voronoiIds = new Set(
      migratedNodes
        .filter((n): n is Record<string, unknown> => isRecord(n) && n.kind === 'voronoiNoise' && typeof n.id === 'string')
        .map((n) => n.id as string),
    )
    const migratedEdges = Array.isArray(value.graph.edges)
      ? value.graph.edges.map((raw) => {
          if (!isRecord(raw) || typeof raw.from !== 'string' || raw.output !== undefined) return raw
          if (legacyVoronoiCellIds.has(raw.from)) return { ...raw, output: 'cell' }
          if (voronoiIds.has(raw.from)) return { ...raw, output: 'f1' }
          return raw
        })
      : value.graph.edges
    value.graph = { ...value.graph, nodes: migratedNodes, edges: migratedEdges }
  }
  if (!isDocument(value)) throw new Error('无效的 Strata 节点图')
  return { name: value.name, preset: value.preset, graph: value.graph }
}

/** 导出文件携带版本号，旧版本地缓存仍可通过相同的字段校验读取。 */
export function serializeDocument(doc: DocumentState): string {
  return JSON.stringify({ version: 1, ...doc }, null, 2)
}
