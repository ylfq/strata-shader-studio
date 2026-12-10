/** 数学端口的内部类型名也是节点图的持久化标识。uv 和 color 分别对应二维、三维浮点向量。 */
export const widths = [2, 3, 4] as const
export type Width = (typeof widths)[number]
export const scalarTypes = ['scalar', 'int', 'uint', 'bool'] as const
export type ScalarType = (typeof scalarTypes)[number]

export const vectorTypes = {
  scalar: { 2: 'uv', 3: 'color', 4: 'vec4' },
  int: { 2: 'ivec2', 3: 'ivec3', 4: 'ivec4' },
  uint: { 2: 'uvec2', 3: 'uvec3', 4: 'uvec4' },
  bool: { 2: 'bvec2', 3: 'bvec3', 4: 'bvec4' },
} as const satisfies Record<ScalarType, Record<Width, string>>

/** 方阵类型（2×2、3×3、4×4），与 Three.js TSL / WGSL 原生方阵类型一一对应。 */
export const matrixTypes = {
  2: 'mat2',
  3: 'mat3',
  4: 'mat4',
} as const satisfies Record<Width, string>

export type VectorType = (typeof vectorTypes)[ScalarType][Width]
export type MatrixType = (typeof matrixTypes)[Width]
export type MathType = ScalarType | VectorType | MatrixType

export const scalarWgsl: Record<ScalarType, string> = { scalar: 'f32', int: 'i32', uint: 'u32', bool: 'bool' }
export const components = ['x', 'y', 'z', 'w'] as const
export const argumentKeys = ['a', 'b', 'c', 'd'] as const

/** 每个实参按分量存储，标量也占一个元素。矩阵按列依次展开。 */
export interface MathInput {
  key: string
  label: string
  type: MathType
  defaults: number[]
  description?: string | undefined
}

/** 单个可复用的原生 WGSL 辅助函数描述符（编译为标准 Three.js FunctionNode 并按依赖图按需引入）。 */
export interface WgslHelper {
  readonly code: string
  readonly includes?: readonly WgslHelper[] | undefined
}

export interface MathOptions {
  description?: string | undefined
  /** 为真时 WGSL 代码是一段包含 return 的函数体，否则是一条表达式。 */
  wgslBody?: boolean | undefined
  /** 当前运算依赖的标准 WGSL 辅助函数列表（由 Three.js FunctionNode includes 管理）。 */
  wgslIncludes?: readonly WgslHelper[] | undefined
}

/** 一条记录对应一个具体重载。id 用于保存节点，name 用于展示运算名，output 表示单个返回值的完整类型。 */
export interface MathSpec extends MathOptions {
  id: string
  label: string
  name: string
  group: string
  inputs: MathInput[]
  output: MathType
  wgsl: string
}

// 从方阵类型表反向建立阶数索引，调用方可直接查到方阵维数。
const matrixSizes = new Map<MathType, Width>()
for (const size of widths) matrixSizes.set(matrixTypes[size], size)

export function matrixSize(type: MathType): Width | null {
  return matrixSizes.get(type) ?? null
}

export function isScalarType(type: MathType): type is ScalarType {
  return scalarTypes.some(scalar => scalar === type)
}

export function laneCount(type: MathType): number {
  const size = matrixSize(type)
  if (size) return size * size
  if (type === 'uv') return 2
  if (type === 'color') return 3
  return type.includes('vec') ? Number(type.at(-1)) : 1
}

export function laneType(type: MathType): ScalarType {
  if (type === 'int' || type.startsWith('ivec')) return 'int'
  if (type === 'uint' || type.startsWith('uvec')) return 'uint'
  if (type === 'bool' || type.startsWith('bvec')) return 'bool'
  return 'scalar'
}

/** 统一生成 WGSL 声明和编辑器签名中显示的类型名。 */
export function typeName(type: MathType): string {
  const size = matrixSize(type)
  if (size) return `mat${size}x${size}<f32>`
  const base = scalarWgsl[laneType(type)]
  const count = laneCount(type)
  return count > 1 ? `vec${count}<${base}>` : base
}

/** 生成节点持久化标识和 TSL 向量构造器使用的短名（如 vec2、ivec3）。 */
export function shortVector(family: ScalarType, size: Width): string {
  const type = vectorTypes[family][size]
  return family === 'scalar' ? `vec${size}` : type
}

/** 构造向量和矩阵列的默认单位向量。 */
export function unit(size: Width, index = 0): number[] {
  return Array.from({ length: size }, (_, i) => Number(i === index))
}

/** 单个数值默认广播到所有分量，显式数组保留每个分量的取值。 */
export function arg(
  key: string,
  type: MathType = 'scalar',
  defaults: number | number[] = 0,
  label = key.toUpperCase(),
  description?: string,
): MathInput {
  return {
    key,
    label,
    type,
    defaults: Array.isArray(defaults) ? defaults : Array<number>(laneCount(type)).fill(defaults),
    ...(description !== undefined ? { description } : {}),
  }
}

export function op(
  id: string,
  label: string,
  name: string,
  group: string,
  inputs: MathInput[],
  output: MathType,
  wgsl: string,
  options: MathOptions = {},
): MathSpec {
  return { id, label, name, group, inputs, output, wgsl, ...options }
}

/** 导入时检查分量是否可直接表示，布尔值在文档中编码为 0 或 1。 */
export function validLane(value: unknown, type: MathType): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false
  switch (laneType(type)) {
    case 'bool':
      return value === 0 || value === 1
    case 'int':
      return Number.isInteger(value) && value >= -2147483648 && value <= 2147483647
    case 'uint':
      return Number.isInteger(value) && value >= 0 && value <= 4294967295
    default:
      return Number.isFinite(Math.fround(value))
  }
}

/** 编辑参数或切换重载时，把本地值限制到目标标量类型的取值范围。 */
export function normalizeLane(value: number, type: MathType): number {
  switch (laneType(type)) {
    case 'bool':
      return value === 0 ? 0 : 1
    case 'int':
      return Math.max(-2147483648, Math.min(2147483647, Math.trunc(value)))
    case 'uint':
      return Math.max(0, Math.min(4294967295, Math.trunc(value)))
    default:
      return value
  }
}
