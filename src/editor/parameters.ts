import type { RangeParam } from '../graph'
import { normalizeLane } from '../math/types'

/** 画布与属性面板共用数值提交规则。软范围只控制滑块，允许手动输入范围外的值。 */
export function normalizeNumber(param: RangeParam, value: number): number | null {
  if (!Number.isFinite(value)) return null
  if (param.softRange) {
    if (!Number.isFinite(Math.fround(value))) return null
  } else {
    const { min, max, step } = param
    const bounded = Math.max(min, Math.min(max, value))
    const snapped = min + Math.round((bounded - min) / step) * step
    // 清除十进制步长在二进制浮点计算中产生的尾差。
    value = Number(Math.max(min, Math.min(max, snapped)).toPrecision(15))
  }
  return param.valueType ? normalizeLane(value, param.valueType) : value
}
