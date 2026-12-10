/**
 * 类型求解器的结构化诊断模型与中文冲突说明生成器。
 * 在连线校验失败时，根据节点当前尚存活的泛型子句与变量域输出精准的中文报错。
 */

import type { MathType } from '../math'
import type { UnifyFailureKind } from './ImplicitConversion'
import { decomposeMathType, type ConcreteBindings, type GenericClause, type TypeExpr, type TypeScheme, type VarEnv } from './TypeAst'
import { formatTypeExprInEnv } from './TypeFormat'
import { resolveClausePort } from './TypeUnifier'

/** 求解器输入的单条有向连线描述。 */
export interface SolverEdge {
  readonly from: string
  readonly to: string
  readonly input: string
  readonly output?: string | undefined
}

/** 求解器输入的单个节点类型约束描述。 */
export interface SolverNode {
  readonly id: string
  readonly label?: string | undefined
  readonly scheme: TypeScheme
  readonly overloadable: boolean
  /** 节点的当前/偏好具体绑定（当输入未完全决定全部泛型参数时尽量保留用户选择）。 */
  readonly preferred?: ConcreteBindings | undefined
  /** 节点是否固定为唯一绑定（用于检查某特定签名是否与当前图兼容）。 */
  readonly locked?: ConcreteBindings | undefined
}

/** 求解过程中某节点当前仍存活的单条泛型子句及其收窄后的变量域。 */
export interface AliveClause {
  readonly clauseIndex: number
  readonly env: VarEnv
}

/** 求解完成后单个节点锁定下来的唯一具体签名及展开端口。 */
export interface SolvedNode {
  readonly id: string
  readonly clauseIndex: number
  readonly clause: GenericClause
  readonly bindings: ConcreteBindings
  readonly inputs: readonly { key: string; type: MathType; laneIndex?: number }[]
  readonly outputs: readonly { key?: string; type: MathType; laneIndex?: number }[]
  readonly pivot: MathType | undefined
}

/** 类型校验失败的机器可读错误码。 */
export type DiagnosticCode =
  | 'CYCLE'
  | 'DUPLICATE_INPUT'
  | 'PORT_MISSING'
  | 'SHAPE_MISMATCH'
  | 'DIM_MISMATCH'
  | 'SCALAR_MISMATCH'

/** 面向编辑器提示条的结构化类型诊断对象。 */
export interface TypeDiagnostic {
  readonly code: DiagnosticCode
  readonly edge?: SolverEdge | undefined
  readonly expected?: string | undefined
  readonly actual?: string | undefined
  readonly message: string
}

/** 整图类型求解的返回联合类型。 */
export type SolveResult =
  | {
      readonly ok: true
      readonly resolved: Map<string, SolvedNode>
      readonly narrowed: Map<string, readonly AliveClause[]>
    }
  | {
      readonly ok: false
      readonly diagnostic: TypeDiagnostic
    }

const EMPTY_ENV: VarEnv = new Map()

/** 将具体 `MathType` 包装为不含变量的常量 `TypeExpr`，供诊断格式化使用。 */
function mathTypeToExpr(type: MathType): TypeExpr {
  const { shape, dim, scalar } = decomposeMathType(type)
  if (shape === 'mat') return { kind: 'mat', dim: { kind: 'dimConst', value: dim } }
  if (shape === 'vec') {
    return { kind: 'vec', dim: { kind: 'dimConst', value: dim }, scalar: { kind: 'scalarConst', value: scalar } }
  }
  return { kind: 'scalar', scalar: { kind: 'scalarConst', value: scalar } }
}

/** 汇总目标节点在当前存活子句集合下指定输入端口仍可接受的类型文本。 */
function summarizeAliveInputPort(node: SolverNode, alive: readonly AliveClause[], portKey: string): string {
  const parts = new Set<string>()
  for (const item of alive) {
    const clause = node.scheme.clauses[item.clauseIndex]
    if (!clause) continue
    const resolved = resolveClausePort(clause, 'in', portKey, item.env)
    if (resolved) parts.add(formatTypeExprInEnv(resolved.expr, resolved.env))
  }
  if (parts.size === 0) {
    const fallbackClause = node.scheme.clauses[alive[0]?.clauseIndex ?? 0]
    const fallbackPort = fallbackClause?.inputs.find(p => !p.variadic && p.key === portKey) ?? fallbackClause?.inputs[0]
    if (fallbackPort) return formatTypeExprInEnv(fallbackPort.type, alive[0]?.env ?? EMPTY_ENV)
    return '未知类型'
  }
  return [...parts].join(' | ')
}

/** 构造前向单步合一失败时的精准中文结构化诊断信息。 */
export function buildForwardFailureDiagnostic(
  edge: SolverEdge,
  reason: UnifyFailureKind,
  emittedType: MathType,
  toNode: SolverNode,
  toAlive: readonly AliveClause[],
): TypeDiagnostic {
  const actual = formatTypeExprInEnv(mathTypeToExpr(emittedType), EMPTY_ENV)
  const expected = summarizeAliveInputPort(toNode, toAlive, edge.input)
  const targetName = toNode.label ? `「${toNode.label}」` : '目标节点'

  switch (reason) {
    case 'DIM_MISMATCH':
      return {
        code: 'DIM_MISMATCH',
        edge,
        actual,
        expected,
        message: `维度不兼容：上游输出 ${actual} 与${targetName}的维度约束 ${expected} 冲突`,
      }
    case 'SCALAR_MISMATCH':
      return {
        code: 'SCALAR_MISMATCH',
        edge,
        actual,
        expected,
        message: `元素类型不兼容：上游输出 ${actual} 与${targetName}要求的类型 ${expected} 冲突`,
      }
    case 'PORT_MISSING':
      return {
        code: 'PORT_MISSING',
        edge,
        actual,
        expected,
        message: `端口不兼容：${targetName}当前签名不支持端口 ${edge.input}`,
      }
    default:
      return {
        code: 'SHAPE_MISMATCH',
        edge,
        actual,
        expected,
        message: `类型不兼容：无法将 ${actual} 连接到${targetName}（期望 ${expected}）`,
      }
  }
}
