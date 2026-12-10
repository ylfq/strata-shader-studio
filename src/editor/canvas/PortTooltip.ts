/**
 * 画布端口类型悬停/聚焦浮层指令（`v-port-tip`）。
 * 整个画布共用单个全局浮层 DOM，通过 `WeakMap` 关联端口元数据以防卸载泄漏，
 * 展示端口方向、中文类型名、具体 WGSL 类型及多态节点的泛型签名约束。
 */

import type { ObjectDirective } from 'vue'
import type { PortType } from '../../graph'
import { describeTypeExpr, formatTypeExpr, type GenericClause, type TypeExpr } from '../../typesystem'
import { portTypes } from '../PortTypes'

/** 绑定到端口 DOM 元素上的提示元数据。 */
export interface PortTipInfo {
  type: PortType
  label: string
  direction: '输入' | '输出'
  typeExpr?: TypeExpr | undefined
  clause?: GenericClause | undefined
}

/** 判断类型表达式是否包含泛型参数、联合或可变元组（需要额外展示签名约束提示）。 */
function isNonConcreteTypeExpr(expr: TypeExpr | undefined): boolean {
  if (!expr) return false
  switch (expr.kind) {
    case 'union':
    case 'gen':
    case 'tuple':
      return true
    case 'scalar':
      return expr.scalar.kind !== 'scalarConst'
    case 'vec':
      return expr.dim.kind !== 'dimConst' || expr.scalar.kind !== 'scalarConst'
    case 'mat':
      return expr.dim.kind !== 'dimConst'
    default:
      return false
  }
}

// 整个画布共用一个浮层；弱引用允许已卸载的端口元素自动回收元数据。
const info = new WeakMap<HTMLElement, PortTipInfo>()
let open: { anchor: HTMLElement; tip: HTMLElement } | undefined
let nextId = 0
let scheduled = 0

/** 关闭当前打开的端口提示浮层并清理全局监听。 */
function close(): void {
  if (!open) return
  const { anchor, tip } = open
  const ids = (anchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id)
  if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '))
  else anchor.removeAttribute('aria-describedby')
  tip.remove()
  open = undefined
  cancelAnimationFrame(scheduled)
  scheduled = 0
  window.removeEventListener('keydown', onEscape, true)
  window.removeEventListener('pointerdown', close, true)
  window.removeEventListener('scroll', reposition, true)
  window.removeEventListener('resize', reposition)
  window.removeEventListener('wheel', reposition, true)
}

function onEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}

/** 计算并更新浮层在视口中的定位，若端口已滚出 `.graph-surface` 可见区域则自动隐藏。 */
function place(): void {
  scheduled = 0
  if (!open) return
  const { anchor, tip } = open
  if (!anchor.isConnected || !anchor.getClientRects().length) {
    close()
    return
  }
  const rect = anchor.getBoundingClientRect()
  const area = anchor.closest('.graph-surface')?.getBoundingClientRect()
  if (
    area &&
    (rect.bottom <= area.top || rect.top >= area.bottom || rect.right <= area.left || rect.left >= area.right)
  ) {
    close()
    return
  }
  const box = tip.getBoundingClientRect()
  const x = Math.max(6, Math.min(window.innerWidth - box.width - 6, rect.left + (rect.width - box.width) / 2))
  const y =
    rect.top >= box.height + 12
      ? rect.top - box.height - 6
      : Math.min(window.innerHeight - box.height - 6, rect.bottom + 6)
  tip.style.left = x + 'px'
  tip.style.top = y + 'px'
}

function reposition(): void {
  if (!scheduled) scheduled = requestAnimationFrame(place)
}

/** 填充提示浮层的文本内容与类型主题色变量。 */
function renderTip(tip: HTMLElement, port: PortTipInfo): void {
  const type = portTypes[port.type]
  const title = document.createElement('strong')
  title.textContent = port.direction + ' · ' + port.label
  const desc = document.createElement('span')
  desc.textContent = type.name + ' '
  const dtype = document.createElement('code')
  dtype.textContent = type.shader
  desc.append(dtype)
  tip.replaceChildren(title, desc)
  if (isNonConcreteTypeExpr(port.typeExpr)) {
    const expr = port.typeExpr!
    const detail = port.clause ? describeTypeExpr(expr, port.clause) : null
    const hint = document.createElement('small')
    hint.textContent = `签名类型：${formatTypeExpr(expr)}` + (detail ? `（${detail}）` : '')
    tip.append(hint)
  }
  tip.dataset.type = port.type
  tip.style.setProperty('--type-color', type.color)
}

function show(event: Event): void {
  const anchor = event.currentTarget
  if (!(anchor instanceof HTMLElement)) return
  const port = info.get(anchor)
  if (!port || open?.anchor === anchor) return
  close()
  const tip = document.createElement('div')
  tip.className = 'graph-port-tip'
  tip.id = 'strata-port-type-' + ++nextId
  tip.setAttribute('role', 'tooltip')
  renderTip(tip, port)
  document.body.append(tip)
  anchor.setAttribute('aria-describedby', [anchor.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '))
  open = { anchor, tip }
  place()
  window.addEventListener('keydown', onEscape, true)
  window.addEventListener('pointerdown', close, true)
  window.addEventListener('resize', reposition)
  window.addEventListener('scroll', reposition, true)
  window.addEventListener('wheel', reposition, { capture: true, passive: true })
}

function leave(event: Event): void {
  const anchor = event.currentTarget
  if (!(anchor instanceof HTMLElement)) return
  if (open?.anchor === anchor && document.activeElement !== anchor) close()
}

function dismiss(event: Event): void {
  if (open?.anchor === event.currentTarget) close()
}

/** 绑定到画布端口按钮的 Vue 自定义指令。 */
export const vPortTip: ObjectDirective<HTMLElement, PortTipInfo> = {
  mounted(el, binding) {
    info.set(el, binding.value)
    el.addEventListener('pointerenter', show)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('focus', show)
    el.addEventListener('blur', dismiss)
    el.addEventListener('pointerdown', dismiss)
  },
  updated(el, binding) {
    // 键盘焦点可能停留在端口上，重载变化时也要同步刷新已打开的提示内容
    const previous = info.get(el)
    const port = binding.value
    info.set(el, port)
    if (
      open?.anchor === el &&
      (previous?.type !== port.type ||
        previous.label !== port.label ||
        previous.direction !== port.direction ||
        previous.typeExpr !== port.typeExpr)
    ) {
      renderTip(open.tip, port)
      reposition()
    }
  },
  beforeUnmount(el) {
    if (open?.anchor === el) close()
    info.delete(el)
    el.removeEventListener('pointerenter', show)
    el.removeEventListener('pointerleave', leave)
    el.removeEventListener('focus', show)
    el.removeEventListener('blur', dismiss)
    el.removeEventListener('pointerdown', dismiss)
  },
}
