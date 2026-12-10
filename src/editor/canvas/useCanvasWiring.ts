/**
 * 画布连线交互状态机组合式函数。
 * 统一管理端口点选/拖线起线、实时兼容端口高亮计算、悬空预览连线、已选/悬停连线状态、
 * 错误诊断气泡提示，以及节点图变更后失效交互状态的自动清理。
 */

import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from 'vue'
import { outputTypeOf, type Edge, type GNode, type Graph } from '../../graph'
import { portTypeOf, portTypes } from '../PortTypes'
import type { ConnectOutcome } from '../useGraphEditor'
import { wirePath, type Point } from '../WirePath'
import { sameEdge, samePort, touches, type Port } from './WireConnections'

/** 连线交互模块依赖的外部图状态与动作回调。 */
export interface CanvasWiringOptions {
  graph: () => Graph
  nodesById: ComputedRef<Map<string, GNode>>
  inputSources: ComputedRef<Map<string, Map<string, { node: GNode; output: string | undefined }>>>
  anchor: (port: Port) => Point
  connect: (from: string, to: string, input: string, output?: string) => ConnectOutcome
  compatiblePorts: (pending: Port) => Set<string>
  onDisconnect: (to: string, input: string) => void
}

/** 端口交互状态类名集合。 */
export interface PortVisualStates {
  'port-pending': boolean
  'port-related': boolean
  'port-incompatible': boolean
}

function portKeyOf(port: Port): string {
  return port.input !== undefined ? `in:${port.id}:${port.input}` : `out:${port.id}:${port.output ?? ''}`
}

/** 封装画布端口连线、断线与兼容提示的完整状态机。 */
export function useCanvasWiring(options: CanvasWiringOptions) {
  const pending = ref<Port>()
  const portDown = ref<{ port: Port; client: Point; pointerId: number }>()
  const pointerAt = ref<Point>({ x: 0, y: 0 })
  const notice = ref('')
  const selectedWire = ref<Edge>()
  const hoveredWire = ref<Edge>()
  const hoveredPort = ref<Port>()
  const focusedPort = ref<Port>()
  let noticeTimer = 0

  /** 正在拖拽或等待配对的悬空连线几何与颜色。 */
  const looseWire = computed(() => {
    const port = pending.value
    if (!port) return undefined
    const node = options.nodesById.value.get(port.id)
    const type = port.input === undefined ? outputTypeOf(node, port.output) : portTypeOf(node, port.input)
    if (!type) return undefined
    const a = options.anchor(port)
    return {
      type,
      stroke: portTypes[type].color,
      d: port.input ? wirePath(pointerAt.value, a) : wirePath(a, pointerAt.value),
    }
  })

  // 拖线/点选起线时实时求解兼容的异性端口，仅将不支持连接的端口变暗
  const compatibleSet = computed(() => (pending.value ? options.compatiblePorts(pending.value) : null))
  const compatibleCount = computed(() => compatibleSet.value?.size ?? 0)

  function selectWire(edge: Edge): void {
    selectedWire.value = { ...edge }
    pending.value = undefined
  }

  function clearWire(): void {
    pending.value = undefined
    selectedWire.value = undefined
    notice.value = ''
  }

  function showNotice(message: string): void {
    window.clearTimeout(noticeTimer)
    notice.value = message
    noticeTimer = window.setTimeout(() => {
      notice.value = ''
    }, 2600)
  }

  function portStates(port: Port): PortVisualStates {
    const active = pending.value
    const compat = compatibleSet.value
    const isOpposite = Boolean(active && (active.input !== undefined) !== (port.input !== undefined))
    const isIncompatible = Boolean(isOpposite && compat && !compat.has(portKeyOf(port)))
    return {
      'port-pending': samePort(active, port),
      'port-related': touches(port, selectedWire.value) || touches(port, hoveredWire.value),
      'port-incompatible': isIncompatible,
    }
  }

  /** 点选两端与拖线释放共用配对逻辑，统一走编辑器严格类型与环路校验。 */
  function activatePort(port: Port): void {
    const start = pending.value
    selectedWire.value = undefined
    if (start && samePort(start, port)) {
      clearWire()
      return
    }
    if (start && !!start.input !== !!port.input) {
      const out = start.input ? port : start
      const inp = start.input ? start : port
      if (inp.input) {
        const outcome = options.connect(out.id, inp.id, inp.input, out.output)
        if (outcome.ok) clearWire()
        else showNotice(outcome.message)
      }
      return
    }
    pending.value = port
    pointerAt.value = options.anchor(port)
    notice.value = ''
  }

  /** 指针在端口按下时启动点选或拖线。 */
  function startPort(event: PointerEvent, port: Port): void {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    activatePort(port)
    portDown.value = { port, client: { x: event.clientX, y: event.clientY }, pointerId: event.pointerId }
  }

  /** 断开指定输入端口连线并清空连线交互态。 */
  function disconnect(to: string, input: string): void {
    options.onDisconnect(to, input)
    clearWire()
  }

  /** 指针移动时更新悬空连线终点世界坐标。 */
  function updatePointerWorld(worldPt: Point): void {
    if (pending.value) pointerAt.value = worldPt
  }

  /** 指针抬起或取消时，若落在另一端口上则完成拖线配对；拖到空白处则取消起线。 */
  function finishPortPointer(event: PointerEvent, cancelled: boolean): void {
    const pressed = portDown.value
    if (!pressed || pressed.pointerId !== event.pointerId) return
    portDown.value = undefined
    if (cancelled) {
      clearWire()
      return
    }
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-port-node]')
    if (target && target.dataset.portNode) {
      const { portNode: id, input, output } = target.dataset
      const port: Port = input === undefined ? { id, output } : { id, input }
      if (!samePort(pressed.port, port)) activatePort(port)
    } else if (Math.hypot(event.clientX - pressed.client.x, event.clientY - pressed.client.y) > 6) {
      clearWire()
    }
  }

  function cancelPortPress(): void {
    portDown.value = undefined
  }

  // 删除节点、撤销或打开新文档后，清理指向旧端口及旧连线的残留状态
  watch(
    [options.nodesById, options.inputSources],
    () => {
      const edges = options.graph().edges
      if (selectedWire.value && !edges.some(edge => sameEdge(selectedWire.value, edge))) {
        selectedWire.value = undefined
      }
      if (hoveredWire.value && !edges.some(edge => sameEdge(hoveredWire.value, edge))) {
        hoveredWire.value = undefined
      }
      if (pending.value) {
        const p = pending.value
        const node = options.nodesById.value.get(p.id)
        if (!(p.input === undefined ? outputTypeOf(node, p.output) : portTypeOf(node, p.input))) clearWire()
      }
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => window.clearTimeout(noticeTimer))

  return {
    pending,
    notice,
    selectedWire,
    hoveredWire,
    hoveredPort,
    focusedPort,
    looseWire,
    compatibleCount,
    selectWire,
    clearWire,
    portStates,
    activatePort,
    startPort,
    disconnect,
    updatePointerWorld,
    finishPortPointer,
    cancelPortPress,
  }
}
