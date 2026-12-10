/**
 * 泛型类型表达式（`TypeExpr`）的视觉配色与约束说明辅助函数。
 * 供 WGSL 运算库详情面板展示泛型输入/输出端口的指示圆点颜色及悬停提示文本。
 */

import { describeTypeExpr, makeMathType, type GenericClause, type TypeExpr } from '../typesystem'
import { portTypes } from './PortTypes'

/** 为任意泛型或具体 `TypeExpr` 推导与全局端口色系一致的代表色。 */
export function typeExprColor(expr: TypeExpr): string {
  switch (expr.kind) {
    case 'scalar':
      return expr.scalar.kind === 'scalarConst' ? portTypes[expr.scalar.value].color : '#82c8e8'
    case 'vec':
      if (expr.dim.kind === 'dimConst' && expr.scalar.kind === 'scalarConst') {
        return portTypes[makeMathType('vec', expr.dim.value, expr.scalar.value)].color
      }
      if (expr.scalar.kind === 'scalarConst') {
        return expr.scalar.value === 'scalar'
          ? '#56de84'
          : expr.scalar.value === 'bool'
            ? '#fa7b82'
            : expr.scalar.value === 'uint'
              ? '#d4e054'
              : '#6aaeff'
      }
      return '#82c8e8'
    case 'gen':
      if (expr.scalar.kind === 'scalarConst') {
        return expr.scalar.value === 'scalar'
          ? '#48d8e8'
          : expr.scalar.value === 'bool'
            ? '#fa7b82'
            : expr.scalar.value === 'uint'
              ? '#d4e054'
              : '#6aaeff'
      }
      return '#82c8e8'
    case 'mat':
      return '#b68eff'
    case 'union': {
      const preferred =
        expr.branches.find(b => b.kind === 'mat') ??
        expr.branches.find(b => b.kind === 'vec') ??
        expr.branches.find(b => b.kind === 'gen') ??
        expr.branches[0]
      return preferred ? typeExprColor(preferred) : '#a5c4df'
    }
    case 'tuple':
      return typeExprColor(expr.elem)
    default:
      return '#a5c4df'
  }
}

/** 生成泛型端口类型表达式的人类可读约束提示文本（用于悬停 title）。 */
export function portConstraintText(expr: TypeExpr, clause: GenericClause): string | undefined {
  return describeTypeExpr(expr, clause) ?? undefined
}
