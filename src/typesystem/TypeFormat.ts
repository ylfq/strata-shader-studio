/**
 * 泛型类型表达式与签名方案的可读格式化器。
 * 统一输出类 TS 冒号风格签名文本，并为端口悬浮提示与类型冲突诊断生成中文约束说明。
 */

import { scalarWgsl } from '../math'
import {
  DIM_1,
  DIM_GEN,
  DIM_VEC,
  SCALAR_ALL,
  SCALAR_INT,
  SCALAR_NUM,
  SCALAR_SIGNED,
  bitsToDims,
  bitsToScalars,
  singleDimOf,
  singleScalarOf,
  type DimExpr,
  type GenericClause,
  type ScalarExpr,
  type TypeExpr,
  type TypeParamDecl,
  type TypeScheme,
  type VarEnv,
} from './TypeAst'

/** 将维度位掩码格式化为联合文本（如 `2 | 3 | 4`）。 */
export function formatDimMask(mask: number): string {
  if (mask === DIM_VEC) return '2 | 3 | 4'
  if (mask === DIM_GEN) return '1 | 2 | 3 | 4'
  return bitsToDims(mask).join(' | ')
}

/** 将标量位掩码格式化为别名或 WGSL 联合文本（如 `Num`、`Int`、`f32 | i32`）。 */
export function formatScalarMask(mask: number): string {
  if (mask === SCALAR_ALL) return 'Scalar'
  if (mask === SCALAR_NUM) return 'Num'
  if (mask === SCALAR_INT) return 'Int'
  if (mask === SCALAR_SIGNED) return 'f32 | i32'
  return bitsToScalars(mask)
    .map(s => scalarWgsl[s])
    .join(' | ')
}

/** 将维度位掩码格式化为数学集合描述（如 `N ∈ {2, 3, 4}`）。 */
export function describeDimMask(mask: number): string {
  return `N ∈ {${bitsToDims(mask).join(', ')}}`
}

/** 将标量位掩码格式化为斜杠分隔的中文提示列表（如 `f32 / i32 / u32`）。 */
export function describeScalarMask(mask: number): string {
  return bitsToScalars(mask)
    .map(s => scalarWgsl[s])
    .join(' / ')
}

/** 格式化未绑定环境下的维度表达式。 */
export function formatDimExpr(dim: DimExpr): string {
  switch (dim.kind) {
    case 'dimConst':
      return String(dim.value)
    case 'dimVar':
      return dim.name
    case 'dimMask':
      return formatDimMask(dim.mask)
  }
}

/** 格式化未绑定环境下的标量表达式。 */
export function formatScalarExpr(scalar: ScalarExpr): string {
  switch (scalar.kind) {
    case 'scalarConst':
      return scalarWgsl[scalar.value]
    case 'scalarVar':
      return scalar.name
    case 'scalarMask':
      return formatScalarMask(scalar.mask)
  }
}

/** 将 `TypeExpr` 格式化为类 TS 风格类型记法（如 `vec<N, T>`、`T | vec<N, T>`、`mat<N>`）。 */
export function formatTypeExpr(expr: TypeExpr): string {
  switch (expr.kind) {
    case 'void':
      return 'void'
    case 'scalar':
      return formatScalarExpr(expr.scalar)
    case 'vec':
      return `vec<${formatDimExpr(expr.dim)}, ${formatScalarExpr(expr.scalar)}>`
    case 'gen':
      return `gen<${formatDimExpr(expr.dim)}, ${formatScalarExpr(expr.scalar)}>`
    case 'mat':
      return `mat<${formatDimExpr(expr.dim)}>`
    case 'union':
      return expr.branches.map(formatTypeExpr).join(' | ')
    case 'tuple':
      return `Tuple<${formatDimExpr(expr.dim)}, ${formatTypeExpr(expr.elem)}>`
  }
}

/** 在给定变量域环境下解析维度表达式的展示文本与当前位掩码。 */
function resolveDimTextInEnv(dim: DimExpr, env: VarEnv): { text: string; mask: number } {
  if (dim.kind === 'dimConst') return { text: String(dim.value), mask: 1 << (dim.value - 1) }
  if (dim.kind === 'dimMask') return { text: formatDimMask(dim.mask), mask: dim.mask }
  const mask = env.get(dim.name)
  if (!mask) return { text: dim.name, mask: 0 }
  const single = singleDimOf(mask)
  if (single !== null) return { text: String(single), mask }
  return { text: mask === DIM_VEC ? dim.name : formatDimMask(mask), mask }
}

/** 在给定变量域环境下解析标量表达式的展示文本。 */
function resolveScalarTextInEnv(scalar: ScalarExpr, env: VarEnv): string {
  if (scalar.kind === 'scalarConst') return scalarWgsl[scalar.value]
  if (scalar.kind === 'scalarMask') return formatScalarMask(scalar.mask)
  const mask = env.get(scalar.name)
  if (!mask) return scalar.name
  const single = singleScalarOf(mask)
  if (single !== null) return scalarWgsl[single]
  return formatScalarMask(mask)
}

/** 在当前已收敛位掩码环境 `env` 下格式化 `TypeExpr`，用于生成精准可读的类型冲突报错。 */
export function formatTypeExprInEnv(expr: TypeExpr, env: VarEnv): string {
  switch (expr.kind) {
    case 'void':
      return 'void'
    case 'scalar':
      return resolveScalarTextInEnv(expr.scalar, env)
    case 'vec': {
      const d = resolveDimTextInEnv(expr.dim, env)
      const s = resolveScalarTextInEnv(expr.scalar, env)
      return `vec<${d.text}, ${s}>`
    }
    case 'gen': {
      const d = resolveDimTextInEnv(expr.dim, env)
      const s = resolveScalarTextInEnv(expr.scalar, env)
      if (d.mask === DIM_1) return s
      if ((d.mask & DIM_1) === 0 && d.mask !== 0) return `vec<${d.text}, ${s}>`
      return `gen<${d.text}, ${s}>`
    }
    case 'mat': {
      const d = resolveDimTextInEnv(expr.dim, env)
      return `mat<${d.text}>`
    }
    case 'union': {
      const parts = [...new Set(expr.branches.map(b => formatTypeExprInEnv(b, env)))]
      return parts.join(' | ')
    }
    case 'tuple': {
      const d = resolveDimTextInEnv(expr.dim, env)
      return `Tuple<${d.text}, ${formatTypeExprInEnv(expr.elem, env)}>`
    }
  }
}

/** 格式化泛型参数声明（省略默认的 `Dim` 与 `Scalar` 上界以保持简洁）。 */
function formatTypeParam(tp: TypeParamDecl): string {
  if (tp.paramKind === 'dim') {
    if (tp.mask === DIM_VEC) return tp.name
    if (tp.mask === DIM_GEN) return `${tp.name} extends 1|2|3|4`
    return `${tp.name} extends ${formatDimMask(tp.mask)}`
  }
  if (tp.mask === SCALAR_ALL) return tp.name
  return `${tp.name} extends ${formatScalarMask(tp.mask)}`
}

/** 将单条泛型子句格式化为类 TS 冒号风格签名，例如 `<N, T extends Num>(vec<N, T>, T | vec<N, T>): vec<N, T>`。 */
export function formatClause(clause: GenericClause, includeParamNames = false): string {
  const head = clause.typeParams.length > 0 ? `<${clause.typeParams.map(formatTypeParam).join(', ')}>` : ''
  const ins = clause.inputs
    .map(p => {
      const prefix = p.variadic ? '...' : ''
      const name = includeParamNames && p.key ? `${p.key}: ` : ''
      return `${prefix}${name}${formatTypeExpr(p.type)}`
    })
    .join(', ')
  const outs =
    clause.outputs.length === 0
      ? 'void'
      : clause.outputs.length === 1
        ? formatTypeExpr(clause.outputs[0]!.type)
        : `(${clause.outputs.map(p => (p.key ? `${p.key}: ` : '') + formatTypeExpr(p.type)).join(', ')})`
  return `${head}(${ins}): ${outs}`
}

/** 将整个 `TypeScheme` 格式化为类 TS 冒号风格（多子句默认换行分隔）。 */
export function formatScheme(scheme: TypeScheme, separator = '\n'): string {
  return scheme.clauses.map(c => formatClause(c)).join(separator)
}

/** 提取端口 `TypeExpr` 引用的全部泛型参数，生成中文约束说明供悬浮提示展示。 */
export function describeTypeExpr(expr: TypeExpr, clause: GenericClause): string | null {
  const dims = new Set<string>()
  const scalars = new Set<string>()
  const visit = (e: TypeExpr): void => {
    switch (e.kind) {
      case 'void':
        return
      case 'scalar':
        if (e.scalar.kind === 'scalarVar') scalars.add(e.scalar.name)
        return
      case 'vec':
      case 'gen':
        if (e.dim.kind === 'dimVar') dims.add(e.dim.name)
        if (e.scalar.kind === 'scalarVar') scalars.add(e.scalar.name)
        return
      case 'mat':
        if (e.dim.kind === 'dimVar') dims.add(e.dim.name)
        return
      case 'union':
        for (const b of e.branches) visit(b)
        return
      case 'tuple':
        if (e.dim.kind === 'dimVar') dims.add(e.dim.name)
        visit(e.elem)
        return
    }
  }
  visit(expr)
  const parts: string[] = []
  for (const tp of clause.typeParams) {
    if (tp.paramKind === 'dim' && dims.has(tp.name)) parts.push(`${tp.name} ∈ {${bitsToDims(tp.mask).join(', ')}}`)
    if (tp.paramKind === 'scalar' && scalars.has(tp.name))
      parts.push(`${tp.name} ∈ {${describeScalarMask(tp.mask)}}`)
  }
  return parts.length > 0 ? parts.join('，') : null
}
