<script lang="ts">
// 同一文档内的所有画布共用 SVG 渐变标识空间，每个实例需要独立前缀。
let nextWireScope = 0
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Edge, GNode, Graph, Kind, Param, ParamValue } from '../graph'
import { definitionOf, inputsOf, isPreviewEnabled, nodeEn, nodeLabel, outputsOf, outputTypeOf, paramsOf } from '../graph'
import { resolveDrivenParam, type DrivenParamState } from '../editor/drivenValues'
import { draggedNode, endNodeDrag, hasDraggedNode, readDraggedNode, type DraggedNode } from '../editor/dragNode'
import { wirePath, type Point } from '../editor/wirePath'
import { portTypes, portTypeOf } from '../editor/portTypes'
import { describeWires, indexConnections, sameEdge, samePort, touches, type Port } from '../editor/canvas/connections'
import {
  cardHeight,
  cardWidth,
  headerHeight,
  outputHeight,
  portAnchor,
  previewSize,
  rowHeight,
} from '../editor/canvas/layout'
import { useGPUThumbnails } from '../editor/canvas/useGPUThumbnails'
import { useViewport } from '../editor/canvas/useViewport'
import Icon from './Icon.vue'
import NodeParamField from './NodeParamField.vue'
import { vPortTip } from './portTip'

const props = defineProps<{
  graph: Graph
  selected: string
  connect: (from: string, to: string, input: string, output?: string) => boolean
}>()
const emit = defineEmits<{
  select: [id: string]
  move: [id: string, x: number, y: number]
  disconnect: [to: string, input: string]
  'toggle-preview': [id: string]
  'edit-param': [id: string, key: string, value: ParamValue]
  'finish-edit': []
  add: []
  'drop-node': [kind: Kind, x: number, y: number, signature?: string]
}>()

type Drag = { pointerId: number; start: Point; origin: Point; id: string | undefined; point: Point }
type DropPreview = {
  kind: Kind | null
  x: number
  y: number
  width: number
  height: number
  label: string
  color: string
}
const surface = ref<HTMLElement>()
const tool = ref<'pointer' | 'hand'>('pointer')
const spaceDown = ref(false)
const drag = ref<Drag>()
const dropPreview = ref<DropPreview>()
const pending = ref<Port>()
const portDown = ref<{ port: Port; client: Point; pointerId: number }>()
const pointerAt = ref<Point>({ x: 0, y: 0 })
const notice = ref('')
const selectedWire = ref<Edge>()
const hoveredWire = ref<Edge>()
const hoveredPort = ref<Port>()
const focusedPort = ref<Port>()
let noticeTimer = 0

const mono = "'IBM Plex Mono', Consolas, monospace"
const gradientPrefix = 'graph-wire-' + ++nextWireScope
const nodesById = computed(() => new Map(props.graph.nodes.map(node => [node.id, node])))
const connections = computed(() => indexConnections(props.graph.edges, nodesById.value))
const inputSources = computed(() => connections.value.inputs)
const connectedOutputs = computed(() => connections.value.outputs)
const { bounds, offset, zoom, local, world, centerPoint, setZoom, fit, wheel, previewPosition, revealPreview } =
  useViewport(surface, () => props.graph.nodes, position)
const { readouts, portReadouts, readoutNodes, spatialNodes, compilingNodes, bindCanvas } = useGPUThumbnails(
  props,
  nodesById,
  {
    bounds,
    offset,
    zoom,
    previewPosition,
  },
)
defineExpose({ fit, centerPoint })

// 只为当前画布用到的节点构建输入行。没有本地参数的端口仅显示连线。
const inputRows = computed(
  () =>
    new Map(
      props.graph.nodes.map(node => {
        const params = paramsOf(node)
        const rows = inputsOf(node).map(port => ({
          ...port,
          param: params.find(param => param.key === port.key),
        }))
        return [node.id, rows] as const
      }),
    ),
)

function selectForEdit(node: GNode): void {
  if (props.selected !== node.id) emit('select', node.id)
}
function drivenParamState(node: GNode, key: string, param: Param): DrivenParamState | undefined {
  const source = inputSources.value.get(node.id)?.get(key)
  if (!source) return undefined
  return resolveDrivenParam(param, source.node, source.output, portReadouts.value, spatialNodes.value)
}
function position(node: GNode): Point {
  return drag.value?.id === node.id ? drag.value.point : node
}
async function togglePreview(node: GNode): Promise<void> {
  const opening = !isPreviewEnabled(node)
  emit('toggle-preview', node.id)
  if (!opening) return
  await nextTick()
  // 重载解析可能替换节点对象，等视图更新后按标识读取最新实例。
  const current = nodesById.value.get(node.id)
  if (current && isPreviewEnabled(current)) revealPreview(current)
}

function anchor(port: Port): Point {
  const node = nodesById.value.get(port.id)
  return node ? portAnchor(node, position(node), port) : { x: 0, y: 0 }
}

const wires = computed(() => describeWires(props.graph.edges, nodesById.value, anchor, gradientPrefix))
const blendedWires = computed(() => wires.value.filter(wire => wire.gradientId))
const looseWire = computed(() => {
  const port = pending.value
  if (!port) return
  const node = nodesById.value.get(port.id)
  const type = port.input === undefined ? outputTypeOf(node, port.output) : portTypeOf(node, port.input)
  if (!type) return
  const a = anchor(port)
  return {
    type,
    stroke: portTypes[type].color,
    d: port.input ? wirePath(pointerAt.value, a) : wirePath(a, pointerAt.value),
  }
})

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
// 拖动期间只更新临时坐标，松开后一次性提交节点位置，避免污染撤销历史。
function beginDrag(event: PointerEvent, node?: GNode): void {
  if (event.button !== 0 && event.button !== 1) return
  const element = event.target
  if (
    !(element instanceof Element) ||
    element.closest('button, input, textarea, select, .param-slot, .wire-hit, .canvas-tools')
  )
    return
  const useHand = tool.value === 'hand' || spaceDown.value || event.button === 1
  const movable = !useHand ? node : undefined
  if (document.activeElement instanceof HTMLElement && document.activeElement !== surface.value) {
    document.activeElement.blur()
  }
  if (movable) emit('select', movable.id)
  else if (!node && event.button === 0 && !spaceDown.value && props.selected) emit('select', '')
  clearWire()
  const point = movable ? { x: movable.x, y: movable.y } : { ...offset.value }
  drag.value = {
    pointerId: event.pointerId,
    start: { x: event.clientX, y: event.clientY },
    origin: point,
    point,
    id: movable?.id,
  }
  if (surface.value) surface.value.setPointerCapture(event.pointerId)
  event.preventDefault()
}
function movePointer(event: PointerEvent): void {
  const client = { x: event.clientX, y: event.clientY }
  if (pending.value) pointerAt.value = world(local(client))
  const active = drag.value
  if (!active || active.pointerId !== event.pointerId) return
  const scale = active.id ? zoom.value : 1
  const x = active.origin.x + (client.x - active.start.x) / scale
  const y = active.origin.y + (client.y - active.start.y) / scale
  active.point = { x, y }
  if (!active.id) offset.value = { x, y }
}
function endPointer(event: PointerEvent, cancelled = false): void {
  const active = drag.value
  if (active?.pointerId === event.pointerId) {
    if (!cancelled && active.id && (active.point.x !== active.origin.x || active.point.y !== active.origin.y)) {
      emit('move', active.id, Math.round(active.point.x), Math.round(active.point.y))
    }
    drag.value = undefined
  }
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
function portStates(port: Port) {
  return {
    'port-pending': samePort(pending.value, port),
    'port-related': touches(port, selectedWire.value) || touches(port, hoveredWire.value),
  }
}

// 点击两端和拖线共用配对逻辑，由编辑器统一检查重载与环路。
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
    if (inp.input && props.connect(out.id, inp.id, inp.input, out.output)) {
      clearWire()
    } else {
      showNotice('无法连接，请检查接口类型和循环引用')
    }
    return
  }
  pending.value = port
  pointerAt.value = anchor(port)
  notice.value = ''
}
function startPort(event: PointerEvent, port: Port): void {
  if (event.button !== 0) return
  event.preventDefault()
  activatePort(port)
  portDown.value = { port, client: { x: event.clientX, y: event.clientY }, pointerId: event.pointerId }
}
function disconnect(to: string, input: string): void {
  emit('disconnect', to, input)
  clearWire()
}
function keydown(event: KeyboardEvent): void {
  const target = event.target instanceof Element ? event.target : undefined
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
  if (event.key === 'Escape') {
    clearWire()
    drag.value = undefined
  }
  if (!surface.value?.contains(document.activeElement) && !surface.value?.matches(':hover')) return
  if (event.code === 'Space' && !target?.closest('button')) {
    event.preventDefault()
    spaceDown.value = true
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    const input = target?.closest<HTMLElement>('.input-port')
    const selected =
      selectedWire.value ??
      (input?.dataset.input && input.dataset.portNode
        ? { to: input.dataset.portNode, input: input.dataset.input }
        : undefined)
    if (!selected) return
    event.preventDefault()
    event.stopImmediatePropagation()
    disconnect(selected.to, selected.input)
  }
}
function keyup(event: KeyboardEvent): void {
  if (event.code === 'Space') spaceDown.value = false
}
function windowBlur(): void {
  spaceDown.value = false
  drag.value = undefined
  portDown.value = undefined
  dropPreview.value = undefined
}

function computeDropTarget(event: DragEvent, dragged: DraggedNode | null): DropPreview {
  const pt = world(local({ x: event.clientX, y: event.clientY }))
  const width = dragged ? cardWidth(dragged) : 200
  const height = dragged ? cardHeight(dragged) : 120
  const def = dragged ? definitionOf(dragged.kind) : undefined
  return {
    kind: dragged?.kind ?? null,
    x: Math.round(pt.x - width / 2),
    y: Math.round(pt.y - headerHeight / 2),
    width,
    height,
    label: dragged ? nodeLabel(dragged) : '放置节点',
    color: def?.color ?? '#8ed9bf',
  }
}

function onDragOver(event: DragEvent): void {
  if (!hasDraggedNode(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  dropPreview.value = computeDropTarget(event, draggedNode.value)
}

function onDragLeave(event: DragEvent): void {
  if (event.relatedTarget instanceof Node && surface.value?.contains(event.relatedTarget)) return
  dropPreview.value = undefined
}

function onDrop(event: DragEvent): void {
  if (!hasDraggedNode(event)) return
  event.preventDefault()
  const dragged = readDraggedNode(event)
  const target = computeDropTarget(event, dragged)
  dropPreview.value = undefined
  endNodeDrag()
  if (!dragged) return
  surface.value?.focus({ preventScroll: true })
  emit('drop-node', dragged.kind, target.x, target.y, dragged.signature)
}

watch(draggedNode, next => {
  if (!next) dropPreview.value = undefined
})
function nodeKey(event: KeyboardEvent, node: GNode): void {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter') {
    emit('select', node.id)
    return
  }
  const delta: Record<string, Point> = {
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
  }
  const d = delta[event.key]
  if (d) {
    event.preventDefault()
    emit('select', node.id)
    const amount = event.shiftKey ? 32 : 8
    emit('move', node.id, node.x + amount * d.x, node.y + amount * d.y)
  }
}

// 删除节点、撤销或打开文档后，清理指向旧端口及连线的交互状态。
watch(
  [nodesById, inputSources],
  () => {
    if (selectedWire.value && !props.graph.edges.some(edge => sameEdge(selectedWire.value, edge)))
      selectedWire.value = undefined
    if (hoveredWire.value && !props.graph.edges.some(edge => sameEdge(hoveredWire.value, edge)))
      hoveredWire.value = undefined
    if (pending.value) {
      const p = pending.value
      const node = nodesById.value.get(p.id)
      if (!(p.input === undefined ? outputTypeOf(node, p.output) : portTypeOf(node, p.input))) clearWire()
    }
  },
  { flush: 'post' },
)

onMounted(() => {
  window.addEventListener('pointermove', movePointer)
  window.addEventListener('pointerup', endPointer)
  window.addEventListener('pointercancel', cancelPointer)
  window.addEventListener('keydown', keydown, true)
  window.addEventListener('keyup', keyup)
  window.addEventListener('blur', windowBlur)
})
function cancelPointer(event: PointerEvent): void {
  endPointer(event, true)
}
onBeforeUnmount(() => {
  window.clearTimeout(noticeTimer)
  window.removeEventListener('pointermove', movePointer)
  window.removeEventListener('pointerup', endPointer)
  window.removeEventListener('pointercancel', cancelPointer)
  window.removeEventListener('keydown', keydown, true)
  window.removeEventListener('keyup', keyup)
  window.removeEventListener('blur', windowBlur)
})
</script>

<template>
  <div
    ref="surface"
    class="graph-surface"
    tabindex="0"
    aria-label="节点画布"
    :class="{
      'hand-tool': tool === 'hand' || spaceDown,
      dragging: drag && !drag.id,
      wiring: pending,
      'drop-active': !!dropPreview,
    }"
    :style="{
      backgroundPosition: `${offset.x}px ${offset.y}px`,
      backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
      '--canvas-mono': mono,
      '--header-height': headerHeight + 'px',
      '--output-height': outputHeight + 'px',
      '--row-height': rowHeight + 'px',
    }"
    @pointerdown="beginDrag($event)"
    @wheel="wheel"
    @dblclick.self="emit('add')"
    @dragenter="onDragOver"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="world" :style="{ transform: `translate(${offset.x}px,${offset.y}px) scale(${zoom})` }">
      <svg class="wires" aria-label="节点连接">
        <defs>
          <linearGradient
            v-for="wire in blendedWires"
            :id="wire.gradientId"
            :key="wire.gradientId"
            gradientUnits="userSpaceOnUse"
            :x1="wire.x1"
            :y1="wire.y1"
            :x2="wire.x2"
            :y2="wire.y2"
          >
            <stop offset="0" :stop-color="wire.colors.start" />
            <stop offset="1" :stop-color="wire.colors.end" />
          </linearGradient>
        </defs>
        <g
          v-for="wire in wires"
          :key="wire.edge.to + '/' + wire.edge.input"
          class="wire-group"
          :data-source-type="wire.sourceType"
          :data-target-type="wire.targetType"
          :data-source-output="wire.edge.output"
          :class="{
            highlighted:
              sameEdge(selectedWire, wire.edge) || touches(hoveredPort, wire.edge) || touches(focusedPort, wire.edge),
          }"
          @pointerenter="hoveredWire = wire.edge"
          @pointerleave="hoveredWire = undefined"
        >
          <path :d="wire.d" :stroke="wire.stroke" class="wire-visible" />
          <path
            :d="wire.d"
            class="wire-hit"
            @pointerdown.stop="selectWire(wire.edge)"
            @dblclick.stop="disconnect(wire.edge.to, wire.edge.input)"
            @contextmenu.prevent.stop="disconnect(wire.edge.to, wire.edge.input)"
          />
        </g>
        <path
          v-if="looseWire"
          :d="looseWire.d"
          :stroke="looseWire.stroke"
          :data-port-type="looseWire.type"
          :data-source-output="pending?.output"
          class="loose-wire"
        />
      </svg>
      <template v-for="node in graph.nodes" :key="node.id">
        <canvas
          v-if="isPreviewEnabled(node)"
          :ref="el => bindCanvas(node.id, el)"
          class="node-preview"
          role="img"
          :aria-label="nodeLabel(node) + '预览'"
          :data-preview-node="node.id"
          :class="{ 'moving-preview': drag?.id === node.id, 'compiling-preview': compilingNodes.has(node.id) }"
          :style="{
            left: previewPosition(node).x + 'px',
            top: previewPosition(node).y + 'px',
            width: previewSize + 'px',
            height: previewSize + 'px',
          }"
          @pointerdown.stop="beginDrag($event, node)"
        />
        <section
          class="graph-node"
          tabindex="0"
          :data-node-id="node.id"
          :class="{ selected: selected === node.id, moving: drag?.id === node.id }"
          :aria-label="nodeLabel(node)"
          :style="{
            left: position(node).x + 'px',
            top: position(node).y + 'px',
            width: cardWidth(node) + 'px',
            height: cardHeight(node) + 'px',
            '--node-accent': definitionOf(node.kind).color,
          }"
          @pointerdown.stop="beginDrag($event, node)"
          @focus.self="selectForEdit(node)"
          @keydown="nodeKey($event, node)"
        >
          <header class="node-header">
            <span class="node-icon"><Icon :name="definitionOf(node.kind).icon ?? node.kind" :size="16" /></span>
            <div class="node-name" :title="nodeLabel(node) + ' · ' + nodeEn(node)">
              <strong>{{ nodeLabel(node) }}</strong>
              <span>{{ nodeEn(node) }}</span>
            </div>
            <button
              class="preview-toggle"
              type="button"
              :aria-pressed="isPreviewEnabled(node)"
              :aria-label="(isPreviewEnabled(node) ? '隐藏' : '显示') + nodeLabel(node) + '预览'"
              :title="isPreviewEnabled(node) ? '隐藏节点预览' : '显示节点预览'"
              @pointerdown.stop
              @click.stop="togglePreview(node)"
            >
              <Icon :name="isPreviewEnabled(node) ? 'eye' : 'eye-off'" :size="15" />
            </button>
          </header>
          <div v-for="port in outputsOf(node)" :key="port.key ?? 'output'" class="output-row">
            <span v-if="!port.key && definitionOf(node.kind).formula" class="formula">{{
              definitionOf(node.kind).formula
            }}</span>
            <span
              v-if="!port.key && readoutNodes.has(node.id)"
              class="scalar-value"
              :aria-label="nodeLabel(node) + '当前值'"
            >
              {{ readouts[node.id] ?? '…' }}
            </span>
            <button
              type="button"
              class="port output-port"
              :data-port-node="node.id"
              :data-output="port.key"
              :data-port-type="port.type"
              :class="portStates({ id: node.id, output: port.key })"
              :aria-pressed="samePort(pending, { id: node.id, output: port.key })"
              v-port-tip="{
                type: port.type,
                label: port.key ? port.label : portTypes[port.type].short,
                direction: '输出',
              }"
              :style="{ '--port-color': portTypes[port.type].color }"
              :aria-label="nodeLabel(node) + '输出' + (port.key ? port.label : portTypes[port.type].short)"
              @pointerenter="hoveredPort = { id: node.id, output: port.key }"
              @pointerleave="hoveredPort = undefined"
              @focus="focusedPort = { id: node.id, output: port.key }"
              @blur="focusedPort = undefined"
              @click="!$event.detail && activatePort({ id: node.id, output: port.key })"
              @pointerdown.stop="startPort($event, { id: node.id, output: port.key })"
              @keydown.enter.prevent="activatePort({ id: node.id, output: port.key })"
              @keydown.space.prevent="activatePort({ id: node.id, output: port.key })"
            >
              <span v-if="port.key" class="component-key">{{ port.label }}</span>
              <template v-else>{{ portTypes[port.type].short }}</template>
              <i :class="{ connected: connectedOutputs.get(node.id)?.has(port.key) }" />
            </button>
          </div>
          <div class="ports">
            <div
              v-for="port in inputRows.get(node.id)"
              :key="port.key"
              class="port-row"
              :class="{ 'has-param': !!port.param }"
              :data-port-node="node.id"
              :data-input="port.key"
            >
              <button
                type="button"
                class="port input-port"
                :data-port-node="node.id"
                :data-input="port.key"
                :data-port-type="port.type"
                :class="[portStates({ id: node.id, input: port.key }), { 'socket-only': !!port.param }]"
                :aria-pressed="samePort(pending, { id: node.id, input: port.key })"
                v-port-tip="{ type: port.type, label: port.label, direction: '输入' }"
                :style="{ '--port-color': portTypes[port.type].color }"
                :aria-label="nodeLabel(node) + '输入' + port.label"
                @pointerenter="hoveredPort = { id: node.id, input: port.key }"
                @pointerleave="hoveredPort = undefined"
                @focus="focusedPort = { id: node.id, input: port.key }"
                @blur="focusedPort = undefined"
                @pointerdown.stop="startPort($event, { id: node.id, input: port.key })"
                @click="!$event.detail && activatePort({ id: node.id, input: port.key })"
                @keydown.enter.prevent="activatePort({ id: node.id, input: port.key })"
                @keydown.space.prevent="activatePort({ id: node.id, input: port.key })"
                @contextmenu.prevent.stop="disconnect(node.id, port.key)"
              >
                <i :class="{ connected: inputSources.get(node.id)?.has(port.key) }" />
                <template v-if="!port.param">{{ port.label }}</template>
              </button>
              <span
                v-if="port.param"
                class="param-slot"
                @pointerdown.capture="selectForEdit(node)"
                @focusin="selectForEdit(node)"
                @contextmenu.prevent.stop="disconnect(node.id, port.key)"
              >
                <NodeParamField
                  :key="node.kind + ':' + (node.signature ?? '')"
                  :node="node"
                  :param="port.param"
                  :label="port.label"
                  :driven-state="drivenParamState(node, port.key, port.param)"
                  @change="emit('edit-param', node.id, port.key, $event)"
                  @finish="emit('finish-edit')"
                />
              </span>
            </div>
          </div>
        </section>
      </template>
      <div
        v-if="dropPreview"
        class="drop-ghost"
        aria-hidden="true"
        :style="{
          left: dropPreview.x + 'px',
          top: dropPreview.y + 'px',
          width: dropPreview.width + 'px',
          height: dropPreview.height + 'px',
          '--node-accent': dropPreview.color,
        }"
      >
        <header class="drop-ghost-header">
          <Icon
            v-if="dropPreview.kind"
            :name="definitionOf(dropPreview.kind).icon ?? dropPreview.kind"
            :size="15"
          />
          <strong>{{ dropPreview.label }}</strong>
        </header>
      </div>
    </div>
    <div v-if="notice || pending || selectedWire" class="cable-help" role="status">
      <span v-if="notice">{{ notice }}</span>
      <span v-else-if="pending">
        选择{{ pending.input ? '输出' : '输入' }}端口
        <kbd>Esc</kbd>
      </span>
      <button v-else-if="selectedWire" type="button" @click="disconnect(selectedWire.to, selectedWire.input)">
        断开选中连线
      </button>
    </div>
    <div class="canvas-tools" role="toolbar" aria-label="画布工具" @pointerdown.stop>
      <button
        type="button"
        title="选择工具"
        aria-label="选择工具"
        :aria-pressed="tool === 'pointer'"
        @click="tool = 'pointer'"
      >
        <Icon name="pointer" :size="16" />
      </button>
      <button
        type="button"
        title="平移画布（空格拖动）"
        aria-label="平移画布"
        :aria-pressed="tool === 'hand'"
        @click="tool = 'hand'"
      >
        <Icon name="hand" :size="16" />
      </button>
      <i />
      <button type="button" title="缩小" aria-label="缩小" @click="setZoom(zoom / 1.2)">
        <Icon name="minus" :size="14" />
      </button>
      <button type="button" class="zoom-value" title="还原至 100%" @click="setZoom(1)">
        {{ Math.round(zoom * 100) }}%
      </button>
      <button type="button" title="放大" aria-label="放大" @click="setZoom(zoom * 1.2)">
        <Icon name="plus" :size="14" />
      </button>
      <i />
      <button type="button" title="适应画布" aria-label="适应画布" @click="fit"><Icon name="fit" :size="16" /></button>
    </div>
  </div>
</template>

<style scoped>
.graph-surface {
  height: 100%;
  width: 100%;
  min-width: 0;
  min-height: 0;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  box-sizing: border-box;
  container-type: inline-size;
  background-color: #151718;
  background-image: radial-gradient(circle, #363a3b 0.85px, transparent 1.15px);
  user-select: none;
  touch-action: none;
  text-align: left;
  outline: none;
}
.graph-surface:focus-visible {
  outline: 1px solid #76ccb1;
  outline-offset: -2px;
}
.world {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  transform-origin: 0 0;
}
.wires {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  overflow: visible;
  pointer-events: none;
  z-index: 0;
}
.wire-visible,
.loose-wire,
.wire-hit {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.wire-visible {
  stroke-width: 2.1;
  opacity: 0.94;
}
.wire-group:hover .wire-visible,
.highlighted .wire-visible {
  stroke-width: 3.5;
  opacity: 1;
}
.wire-hit {
  stroke: transparent;
  stroke-width: 14;
  pointer-events: stroke;
  cursor: pointer;
}
.loose-wire {
  stroke-dasharray: 6 5;
  stroke-width: 2;
}
.graph-node {
  position: absolute;
  z-index: 1;
  box-sizing: border-box;
  border-radius: 9px;
  background: #232627;
  color: #eaeded;
  box-shadow:
    inset 0 0 0 1px #43494a,
    0 5px 12px #0003;
  cursor: grab;
  outline: none;
}
.graph-node.selected,
.graph-node:focus-visible {
  z-index: 2;
  box-shadow:
    inset 0 0 0 1.5px #8ed9bf,
    0 0 0 3px #80dbac0d,
    0 5px 14px #0003;
}
.graph-node.moving,
.dragging,
.dragging * {
  cursor: grabbing !important;
}
.hand-tool,
.hand-tool .graph-node {
  cursor: grab;
}
.wiring,
.wiring .port {
  cursor: crosshair;
}
.graph-surface.drop-active {
  box-shadow: inset 0 0 0 1.5px #8ed9bf59;
}
.drop-ghost {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  box-sizing: border-box;
  border-radius: 9px;
  border: 1.5px dashed color-mix(in srgb, var(--node-accent) 75%, #a5ebc3);
  background: color-mix(in srgb, var(--node-accent) 10%, #1d2422b8);
  box-shadow: 0 8px 24px #0006;
}
.drop-ghost-header {
  height: var(--header-height);
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: color-mix(in srgb, var(--node-accent) 65%, #eff7f2);
  font-size: 13px;
}
.node-header {
  height: var(--header-height);
  padding: 0 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
}
.node-icon {
  color: var(--node-accent);
  background: color-mix(in srgb, var(--node-accent) 12%, #242729);
  border: 1px solid color-mix(in srgb, var(--node-accent) 24%, #293032);
  display: grid;
  place-items: center;
  border-radius: 6px;
  width: 29px;
  height: 29px;
  box-sizing: border-box;
  flex: none;
}
.node-name {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.node-name strong,
.node-name span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.node-name strong {
  font-size: 13px;
  line-height: 15px;
  font-weight: 600;
  letter-spacing: 0.025em;
  white-space: nowrap;
  color: #f0f2ef;
}
.node-name span {
  font: 9px/1.1 var(--canvas-mono);
  letter-spacing: 0.035em;
  color: #a4acac;
  white-space: nowrap;
}
.preview-toggle {
  margin-left: auto;
  flex: none;
  display: grid;
  place-items: center;
  width: 25px;
  height: 25px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #86918d;
  cursor: pointer;
}
.preview-toggle[aria-pressed='true'] {
  color: #abd9c4;
  background: #344139;
}
.preview-toggle:hover,
.preview-toggle:focus-visible {
  color: #d8f4e4;
  background: #3c4942;
}
.preview-toggle:focus-visible {
  outline: 1px solid #9be5cb;
}
.node-preview {
  display: block;
  position: absolute;
  z-index: 1;
  box-sizing: border-box;
  border: 1px solid #5b6462;
  border-radius: 6px;
  background: #192020;
  box-shadow: 0 3px 10px #0005;
  cursor: grab;
}
.node-preview.moving-preview {
  cursor: grabbing;
}
.node-preview.compiling-preview {
  background: linear-gradient(110deg, #192020 25%, #24302d 45%, #192020 65%);
  background-size: 200% 100%;
  animation: preview-shimmer 1.3s linear infinite;
}
@keyframes preview-shimmer {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: -100% 0;
  }
}
.output-row {
  height: var(--output-height);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 7px;
  background: #ffffff03;
  border-block: 1px solid #ffffff09;
  padding-left: 11px;
}
.formula,
.scalar-value {
  font: 10px/1.4 var(--canvas-mono);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.formula {
  color: #aebbb6;
}
.scalar-value {
  color: #c5e6d6;
  font-weight: 600;
  flex-shrink: 0;
}
.ports {
  position: absolute;
  bottom: 7px;
  left: 0;
  right: 0;
}
.port-row {
  position: relative;
  height: var(--row-height);
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 4px;
  padding-right: 10px;
}
.port-row.has-param {
  padding-left: 10px;
  gap: 0;
}
.param-slot {
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  cursor: default;
}
.port {
  height: 24px;
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: crosshair;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: color-mix(in srgb, var(--port-color) 55%, #d0d5d2);
  font-family: inherit;
  font-size: 11px;
  white-space: nowrap;
  box-sizing: border-box;
  line-height: 1;
}
.input-port {
  padding: 0 4px 0 12px;
  flex: 0 0 auto;
}
.input-port.socket-only {
  position: absolute;
  left: -6px;
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 24px;
  padding: 0;
  z-index: 2;
}
.input-port.socket-only:hover,
.input-port.socket-only:focus-visible,
.input-port.socket-only.port-pending,
.input-port.socket-only.port-related {
  background: transparent;
}
.input-port.socket-only i {
  left: 1.5px;
}
.output-port {
  margin-left: auto;
  padding: 0 12px 0 6px;
}
.port i {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 9px;
  height: 9px;
  box-sizing: border-box;
  border: 2px solid var(--port-color);
  border-radius: 50%;
  background: #232627;
}
.port i.connected {
  background: var(--port-color);
  box-shadow: 0 0 0 2px #232627;
}
.input-port i {
  left: -4.5px;
}
.output-port i {
  right: -4.5px;
}
.component-key {
  font: 600 11px/1 var(--canvas-mono);
}
.port:hover,
.port:focus-visible,
.port-pending,
.port-related {
  color: var(--port-color);
  background: color-mix(in srgb, var(--port-color) 10%, transparent);
}
.port:hover i,
.port:focus-visible i,
.port-pending i,
.port-related i {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--port-color) 35%, transparent);
}
.canvas-tools,
.cable-help {
  position: absolute;
  background: #212425;
  border: 1px solid #393d3e;
  box-shadow: 0 4px 14px #0003;
  border-radius: 8px;
}
.canvas-tools {
  bottom: 18px;
  left: 18px;
  padding: 5px;
  display: flex;
  align-items: center;
  gap: 1px;
  cursor: default;
}
.canvas-tools button,
.cable-help button {
  font: inherit;
  border: 0;
  cursor: pointer;
  border-radius: 4px;
  color: #b6bdbb;
  background: transparent;
  line-height: 1;
}
.canvas-tools button {
  display: grid;
  place-items: center;
  min-width: 27px;
  height: 27px;
  padding: 0 5px;
}
.canvas-tools button:hover,
.cable-help button:hover {
  background: #383e3e;
  color: #fff;
}
.canvas-tools button[aria-pressed='true'] {
  color: #9be5cb;
  background: #34423e;
}
.canvas-tools i {
  height: 15px;
  width: 1px;
  background: #414645;
  margin: 0 3px;
}
.canvas-tools .zoom-value {
  min-width: 36px;
  font: 10px var(--canvas-mono);
  padding: 0;
  color: #d2d7d5;
}
.canvas-tools button:focus-visible,
.cable-help button:focus-visible {
  outline: 1px solid #9be5cb;
}
.port:focus-visible {
  outline: 1px solid var(--port-color);
}
.cable-help {
  left: 50%;
  bottom: 70px;
  transform: translateX(-50%);
  padding: 7px 10px;
  white-space: nowrap;
  font-size: 11px;
  line-height: 1.3;
  color: #d9e4de;
}
.cable-help button {
  padding: 3px 7px;
  font-size: 12px;
}
.cable-help kbd {
  padding: 1px 4px;
  margin-left: 4px;
  border: 1px solid #54605a;
  border-radius: 3px;
  font-size: 10px;
}
@container (max-width:480px) {
  .canvas-tools {
    left: 12px;
    bottom: 12px;
  }
}
@media (pointer: coarse) {
  .canvas-tools button {
    min-width: 33px;
    height: 33px;
  }
  .port {
    min-width: 44px;
  }
}
</style>
