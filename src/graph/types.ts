import type { MathKind } from '../math/registry'
import type { MathType, ScalarType, VectorType, MatrixType } from '../math/types'

export type BinaryMathKind = 'add' | 'subtract' | 'product' | 'divide' | 'min' | 'max'
export type UnaryMathKind = 'sin' | 'cos' | 'abs' | 'fract'
/** 拆分节点固定输入向量的宽度和元素类型，输出端口按分量命名。 */
export const splitInputs = {
  'split.vec2': 'uv',
  'split.vec3': 'color',
  'split.vec4': 'vec4',
  'split.ivec2': 'ivec2',
  'split.ivec3': 'ivec3',
  'split.ivec4': 'ivec4',
  'split.uvec2': 'uvec2',
  'split.uvec3': 'uvec3',
  'split.uvec4': 'uvec4',
  'split.bvec2': 'bvec2',
  'split.bvec3': 'bvec3',
  'split.bvec4': 'bvec4',
} as const satisfies Record<string, VectorType>
export type SplitKind = keyof typeof splitInputs
export type BuiltinKind =
  | 'uv'
  | 'noise'
  | 'perlin'
  | 'simplex'
  | 'ridged'
  | 'voronoi'
  | 'crackle'
  | 'white'
  | 'wave'
  | 'checker'
  | 'marble'
  | 'ramp'
  | 'mix'
  | 'multiply'
  | 'output'
  | 'time'
  | 'value'
  | BinaryMathKind
  | UnaryMathKind
export type Kind = BuiltinKind | MathKind | SplitKind

export type PortType = MathType
export type ParamValue = number | string | number[]
export type Params = Record<string, ParamValue>

/** 文档保存用户选中的默认签名。推断产生的临时节点与原节点共用标识。 */
export interface GNode {
  id: string
  kind: Kind
  x: number
  y: number
  params: Params
  preview?: boolean
  /** 只保存用户在其他签名上编辑过的参数，切换回该签名时恢复。 */
  overloadParams?: Partial<Record<Kind, Params>>
}

export interface Edge {
  from: string
  to: string
  input: string
  /** 普通节点省略此字段。拆分节点用 x、y、z、w 指定来源分量。 */
  output?: string
}
export interface Graph {
  nodes: GNode[]
  edges: Edge[]
}

interface Field {
  key: string
  label: string
}
export interface RangeParam extends Field {
  type: 'range'
  valueType?: ScalarType
  min: number
  max: number
  step: number
  /** 软范围只限制滑块，允许手动输入范围外的有效数值。 */
  softRange?: boolean
}
export interface ColorParam extends Field {
  type: 'color'
}
export interface TupleParam extends Field {
  type: 'tuple'
  valueType: VectorType | MatrixType
}
export type Param = RangeParam | ColorParam | TupleParam

export interface InputPort extends Field {
  type: PortType
}
export interface OutputPort {
  key?: string
  label: string
  type: PortType
}

export interface NodeDefinition {
  label: string
  en: string
  group: string
  color: string
  inputs: InputPort[]
  /** 默认输出的类型。命名输出统一通过 outputPorts 查询。 */
  output: PortType | null
  params: Param[]
}
