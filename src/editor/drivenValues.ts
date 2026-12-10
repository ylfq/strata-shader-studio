import { outputTypeOf, type GNode, type Param } from '../graph'
import { formatScalarReadout, formatTypedScalar, readoutPortKey, type PortReadout } from '../gpu'
import { laneCount, matrixSize, type MatrixType, type ScalarType, type VectorType } from '../math/types'

/**
 * 已连接输入参数的实时展示状态：
 * - `spatial`: 上游依赖 UV/采样坐标，逐像素变化，无单一常数值；
 * - `pending`: 非空间上游正在等待 GPU 回读首帧结果；
 * - `scalar` / `color` / `tuple`: 非空间上游的当前实时有效值（含广播展开）。
 */
export type DrivenParamState =
  | { kind: 'spatial' }
  | { kind: 'pending' }
  | { kind: 'scalar'; value: number; text: string; valueType: ScalarType }
  | { kind: 'color'; hex: string; rgb: [number, number, number] }
  | { kind: 'tuple'; value: number[]; valueType: VectorType | MatrixType }

export function rgbToHex(r: number, g: number, b: number): string {
  const channel = (v: number) =>
    Math.round(Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0)) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${channel(r)}${channel(g)}${channel(b)}`
}

export function formatTupleLane(value: number, lane: ScalarType): string {
  if (lane === 'bool') return value ? 'T' : 'F'
  if (lane === 'int' || lane === 'uint') return String(Math.trunc(value))
  return formatScalarReadout(value)
}

/** 将上游输出端口的实时 GPU 读数转换为目标参数属性当前生效的展示值。 */
export function resolveDrivenParam(
  param: Param,
  sourceNode: GNode,
  sourceOutput: string | undefined,
  portReadouts: Readonly<Record<string, PortReadout>>,
  spatialNodes: ReadonlySet<string>,
): DrivenParamState {
  if (spatialNodes.has(sourceNode.id)) {
    return { kind: 'spatial' }
  }
  const sourceType = outputTypeOf(sourceNode, sourceOutput)
  if (!sourceType) return { kind: 'pending' }

  const readout = portReadouts[readoutPortKey(sourceNode.id, sourceOutput)]
  if (!readout || readout.type !== sourceType || readout.lanes.length !== laneCount(sourceType)) {
    return { kind: 'pending' }
  }

  if (param.type === 'range') {
    const valueType: ScalarType = param.valueType ?? 'scalar'
    const raw = readout.lanes[0] ?? 0
    return {
      kind: 'scalar',
      value: raw,
      text: formatTypedScalar(raw, valueType),
      valueType,
    }
  }

  if (param.type === 'color') {
    const lanes = readout.lanes
    const r = lanes[0] ?? 0
    const g = lanes.length >= 3 ? lanes[1]! : r
    const b = lanes.length >= 3 ? lanes[2]! : r
    return {
      kind: 'color',
      hex: rgbToHex(r, g, b),
      rgb: [r, g, b],
    }
  }

  const expectedCount = laneCount(param.valueType)
  const lanes =
    readout.lanes.length === expectedCount
      ? readout.lanes
      : readout.lanes.length === 1 && !matrixSize(param.valueType)
        ? Array<number>(expectedCount).fill(readout.lanes[0]!)
        : null
  if (!lanes) return { kind: 'pending' }
  return {
    kind: 'tuple',
    value: lanes,
    valueType: param.valueType,
  }
}
