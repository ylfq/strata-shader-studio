import type { MathType, MatrixType, ScalarType, VectorType } from '../math/types'
import type { NodeInputs } from './compile/inputs'
import type { NodeOutput, ShaderOps } from './compile/operations'

/** 全局唯一的节点类型标识（每个概念节点只有一个 kind）。 */
export type Kind = string

export type PortType = MathType
export type ParamValue = number | string | number[]
export type Params = Record<string, ParamValue>

/** 文档保存用户选中的节点类型与默认签名。推断产生的视图与原节点共用标识。 */
export interface GNode {
  id: string
  kind: Kind
  x: number
  y: number
  params: Params
  preview?: boolean
  /** 多态节点的签名标识；省略时使用该节点的第一个（默认）签名。 */
  signature?: string
  /** 只保存用户在其他签名上编辑过的参数，切换回该签名时恢复。 */
  overloadParams?: Partial<Record<string, Params>>
}

export interface Edge {
  from: string
  to: string
  input: string
  /** 普通节点省略此字段。多输出节点用端口键（如 x、y、z、w）指定来源分量。 */
  output?: string
}

export interface Graph {
  nodes: GNode[]
  edges: Edge[]
}

interface Field {
  key: string
  label: string
  description?: string | undefined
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

export interface NodeLibraryMeta {
  /** 运算库中的展示名称（如 '+'、'clamp'、'Split'、'Combine'）。 */
  name: string
  /** 运算库分类名称（如 '算术'、'组合与拆分'、'向量与几何'）。 */
  group: string
  /** 是否属于「组合与拆分」组件类节点。 */
  component?: boolean
  /** 是否参与左侧「基础运算」快捷搜索结果（默认 true）。 */
  quickSearch?: boolean
  /** 附加搜索词。 */
  search?: string[]
}

/** 单个节点内的一组具体端口类型签名。 */
export interface NodeSignature {
  id: string
  /** 可选：该签名专属的展示名称（如「拆分 Vec3」、「组合 IVec2」）。 */
  label?: string
  /** 可选：该签名专属的英文副标题。 */
  en?: string
  inputs: InputPort[]
  outputs: OutputPort[]
  output: PortType | null
  params: Param[]
  defaults: Readonly<Params>
  previewType?: PortType
  compile?: NodeCompiler
}

export interface NodeCompileContext<T> {
  node: GNode
  signature: NodeSignature
  uv: T
  time: T
  ops: ShaderOps<T>
  inputs: NodeInputs<T>
}

export type NodeCompiler = <T>(ctx: NodeCompileContext<T>) => NodeOutput<T>

/**
 * 统一的多态节点定义契约。
 * 每个概念节点仅注册一个 kind；所有重载签名内聚在 signatures 中，不再跨节点隐式分组。
 */
export interface NodeDefinition {
  kind: Kind
  label: string
  en: string
  group: string
  color: string
  description?: string
  /** 图标名称；省略时默认回退到 kind。 */
  icon?: string
  /** 默认签名的便捷视图（等价于 signatures[0]）。 */
  inputs: InputPort[]
  outputs: OutputPort[]
  output: PortType | null
  params: Param[]
  defaults: Readonly<Params>
  /** 节点支持的全部具体签名（至少一项，signatures[0] 为默认签名）。 */
  signatures: readonly NodeSignature[]
  /** 连线时是否允许在 signatures 之间自动推断重载。 */
  overloadable: boolean
  /** 是否在右侧属性面板展示目标类型切换下拉框。 */
  signatureSelectable?: boolean
  /** 是否允许同标量族的标量自动广播到向量输入端口。 */
  broadcast?: boolean
  /** 节点上方缩略图默认是否开启。 */
  defaultPreview?: boolean
  /** 卡片输出行显示的简短公式。 */
  formula?: string
  /** 是否依赖采样坐标（可按已连接的输入动态判断）。 */
  spatial?: boolean | ((connectedInputs: ReadonlySet<string>) => boolean)
  /** 是否直接依赖动画时钟。 */
  animated?: boolean
  /** 在无空间依赖且单标量输出时是否显示实时标量读数。 */
  readout?: boolean
  /** 默认预览值类型覆写（多输出节点如拆分节点无单一 output 时用于决定 RGB 预览映射）。 */
  previewType?: PortType
  /** 运算库索引元数据；省略表示不在运算库弹窗中展示。 */
  library?: NodeLibraryMeta
  /** 节点级默认编译实现（签名未覆写时使用）。 */
  compile: NodeCompiler
}
