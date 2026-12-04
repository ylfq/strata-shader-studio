import type { ObjectDirective } from 'vue'
import type { PortType } from '../graph'
import { portTypes } from '../editor/portTypes'

interface PortInfo {
  type: PortType
  label: string
  direction: '输入' | '输出'
}
// 整个画布共用一个浮层。弱引用允许已卸载的端口释放绑定信息。
const info = new WeakMap<HTMLElement, PortInfo>()
let open: { anchor: HTMLElement; tip: HTMLElement } | undefined
let nextId = 0
let scheduled = 0

function close() {
  if (!open) return
  const { anchor, tip } = open
  const ids = (anchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id)
  if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '))
  else anchor.removeAttribute('aria-describedby')
  tip.remove()
  open = undefined
  cancelAnimationFrame(scheduled)
  scheduled = 0
  window.removeEventListener('keydown', escape, true)
  window.removeEventListener('pointerdown', close, true)
  window.removeEventListener('scroll', reposition, true)
  window.removeEventListener('resize', reposition)
  window.removeEventListener('wheel', reposition, true)
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}
function place() {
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
function reposition() {
  if (!scheduled) scheduled = requestAnimationFrame(place)
}
function renderTip(tip: HTMLElement, port: PortInfo) {
  const type = portTypes[port.type]
  const title = document.createElement('strong')
  title.textContent = port.direction + ' · ' + port.label
  const desc = document.createElement('span')
  desc.textContent = type.name + ' '
  const dtype = document.createElement('code')
  dtype.textContent = type.shader
  desc.append(dtype)
  tip.replaceChildren(title, desc)
  if (port.direction === '输入' && port.type === 'color') {
    const hint = document.createElement('small')
    hint.textContent = '也可接入标量作为灰度'
    tip.append(hint)
  }
  tip.dataset.type = port.type
  tip.style.setProperty('--type-color', type.color)
}
function show(event: Event) {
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
  window.addEventListener('keydown', escape, true)
  window.addEventListener('pointerdown', close, true)
  window.addEventListener('resize', reposition)
  window.addEventListener('scroll', reposition, true)
  window.addEventListener('wheel', reposition, { capture: true, passive: true })
}
function leave(event: Event) {
  const anchor = event.currentTarget
  if (!(anchor instanceof HTMLElement)) return
  if (open?.anchor === anchor && document.activeElement !== anchor) close()
}
function dismiss(event: Event) {
  if (open?.anchor === event.currentTarget) close()
}

export const vPortTip: ObjectDirective<HTMLElement, PortInfo> = {
  mounted(el, binding) {
    info.set(el, binding.value)
    el.addEventListener('pointerenter', show)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('focus', show)
    el.addEventListener('blur', dismiss)
    el.addEventListener('pointerdown', dismiss)
  },
  updated(el, binding) {
    // 键盘焦点可能停留在端口上，重载变化时也要刷新已经打开的提示。
    const previous = info.get(el)
    const port = binding.value
    info.set(el, port)
    if (
      open?.anchor === el &&
      (previous?.type !== port.type || previous.label !== port.label || previous.direction !== port.direction)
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
