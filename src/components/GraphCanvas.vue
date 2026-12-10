<script lang="ts">
// 同一文档内的所有画布共用 SVG 渐变标识空间，每个画布实例需要独立的递增前缀
let nextWireScope = 0
</script>

<script setup lang="ts">
/**
 * 节点图可视化编辑画布容器。
 * 组合视口平移缩放、缩略图 WebGPU 绑定、连线状态机、拖拽框选与拖放预览五个组合式函数，
 * 并通过子组件分别渲染连线层、节点卡片与悬浮工具栏。
 */

import { computed, nextTick, ref } from 'vue'
import {
  definitionOf,
  inputsOf,
  isPreviewEnabled,
  nodeLabel,
  paramsOf,
  type GNode,
  type Graph,
  type Kind,
  type Param,
  type ParamValue,
} from '../graph'
import { resolveDrivenParam, type DrivenParamState } from '../editor/DrivenValues'
import type { Point } from '../editor/WirePath'
import { headerHeight, outputHeight, portAnchor, previewSize, rowHeight } from '../editor/canvas/CanvasLayout'
import { describeWires, indexConnections, type Port } from '../editor/canvas/WireConnections'
import { useCanvasDrag } from '../editor/canvas/useCanvasDrag'
import { useCanvasDrop } from '../editor/canvas/useCanvasDrop'
import { useCanvasWiring } from '../editor/canvas/useCanvasWiring'
import { useGPUThumbnails } from '../editor/canvas/useGPUThumbnails'
import { useViewport } from '../editor/canvas/useViewport'
import type { ConnectOutcome } from '../editor/useGraphEditor'
import CanvasNodeCard, { type NodeInputRow } from './CanvasNodeCard.vue'
import CanvasToolbar from './CanvasToolbar.vue'
import CanvasWireLayer from './CanvasWireLayer.vue'
import Icon from './Icon.vue'

const props = defineProps<{
  graph: Graph
  selected: string
  selectedIds: ReadonlySet<string>
  connect: (from: string, to: string, input: string, output?: string) => ConnectOutcome
  compatiblePorts: (pending: Port) => Set<string>
}>()

const emit = defineEmits<{
  select: [id: string]
  'select-many': [ids: readonly string[], primary?: string]
  move: [id: string, x: number, y: number]
  'move-many': [updates: readonly { id: string; x: number; y: number }[]]
  disconnect: [to: string, input: string]
  'toggle-preview': [id: string]
  'edit-param': [id: string, key: string, value: ParamValue]
  'finish-edit': []
  add: []
  'drop-node': [kind: Kind, x: number, y: number, signature?: string]
}>()

const surface = ref<HTMLElement>()
const mono = "'IBM Plex Mono', Consolas, monospace"
const gradientPrefix = 'graph-wire-' + ++nextWireScope

const nodesById = computed(() => new Map(props.graph.nodes.map(node => [node.id, node])))
const connections = computed(() => indexConnections(props.graph.edges, nodesById.value))
const inputSources = computed(() => connections.value.inputs)
const connectedOutputs = computed(() => connections.value.outputs)

// 视口与拖拽互相引用：先挂载延迟坐标读取委托，待 useCanvasDrag 创建后绑定实时拖拽位置
let positionOfNode: (node: GNode) => Point = node => node
const viewport = useViewport(
  surface,
  () => props.graph.nodes,
  node => positionOfNode(node),
)

const { readouts, portReadouts, readoutNodes, spatialNodes, compilingNodes, bindCanvas } = useGPUThumbnails(
  props,
  nodesById,
  viewport,
)

function anchor(port: Port): Point {
  const node = nodesById.value.get(port.id)
  return node ? portAnchor(node, positionOfNode(node), port) : { x: 0, y: 0 }
}

const wiring = useCanvasWiring({
  graph: () => props.graph,
  nodesById,
  inputSources,
  anchor,
  connect: props.connect,
  compatiblePorts: props.compatiblePorts,
  onDisconnect: (to, input) => emit('disconnect', to, input),
})

const drop = useCanvasDrop({
  surface,
  local: viewport.local,
  world: viewport.world,
  onDropNode: (kind, x, y, signature) => emit('drop-node', kind, x, y, signature),
})

const dragCtrl = useCanvasDrag({
  surface,
  viewport,
  nodes: () => props.graph.nodes,
  nodesById,
  selectedIds: () => props.selectedIds,
  onSelect: id => emit('select', id),
  onSelectMany: (ids, primary) => emit('select-many', ids, primary),
  onMoveMany: updates => emit('move-many', updates),
  onClearWire: wiring.clearWire,
  onWirePointerMove: wiring.updatePointerWorld,
  onWirePointerEnd: wiring.finishPortPointer,
  onDeleteKey: target => {
    const input = target?.closest<HTMLElement>('.input-port')
    const targetWire =
      wiring.selectedWire.value ??
      (input?.dataset.input && input.dataset.portNode
        ? { to: input.dataset.portNode, input: input.dataset.input }
        : undefined)
    if (!targetWire) return false
    wiring.disconnect(targetWire.to, targetWire.input)
    return true
  },
  onWindowBlur: () => {
    wiring.cancelPortPress()
    drop.clearPreview()
  },
})
positionOfNode = dragCtrl.position

defineExpose({ fit: viewport.fit, centerPoint: viewport.centerPoint })

// 只为当前画布用到的节点构建输入行；无本地参数的端口仅显示连线插槽
const inputRows = computed(
  () =>
    new Map<string, NodeInputRow[]>(
      props.graph.nodes.map(node => {
        const params = paramsOf(node)
        const rows: NodeInputRow[] = inputsOf(node).map(port => ({
          ...port,
          param: params.find(param => param.key === port.key),
        }))
        return [node.id, rows] as const
      }),
    ),
)

const wires = computed(() => describeWires(props.graph.edges, nodesById.value, anchor, gradientPrefix))
const blendedWires = computed(() => wires.value.filter(wire => wire.gradientId))

function selectForEdit(node: GNode): void {
  if (props.selected !== node.id) emit('select', node.id)
}

function drivenParamState(node: GNode, key: string, param: Param): DrivenParamState | undefined {
  const source = inputSources.value.get(node.id)?.get(key)
  if (!source) return undefined
  return resolveDrivenParam(param, source.node, source.output, portReadouts.value, spatialNodes.value)
}

async function togglePreview(node: GNode): Promise<void> {
  const opening = !isPreviewEnabled(node)
  emit('toggle-preview', node.id)
  if (!opening) return
  await nextTick()
  // 重载解析可能替换节点对象，等待视图更新后按 ID 读取最新实例
  const current = nodesById.value.get(node.id)
  if (current && isPreviewEnabled(current)) viewport.revealPreview(current)
}

function nudgeNode(node: GNode, dx: number, dy: number): void {
  if (props.selectedIds.has(node.id) && props.selectedIds.size > 1) {
    const updates: { id: string; x: number; y: number }[] = []
    for (const id of props.selectedIds) {
      const item = nodesById.value.get(id)
      if (item) updates.push({ id, x: item.x + dx, y: item.y + dy })
    }
    emit('move-many', updates)
  } else {
    emit('select', node.id)
    emit('move', node.id, node.x + dx, node.y + dy)
  }
}
</script>

<template>
  <div
    ref="surface"
    class="graph-surface"
    tabindex="0"
    aria-label="节点画布"
    :class="{
      'hand-tool': dragCtrl.tool.value === 'hand' || dragCtrl.spaceDown.value,
      dragging: dragCtrl.drag.value?.kind === 'pan',
      marqueeing: dragCtrl.drag.value?.kind === 'marquee' && dragCtrl.drag.value.moved,
      wiring: wiring.pending.value,
      'drop-active': !!drop.dropPreview.value,
    }"
    :style="{
      backgroundPosition: `${viewport.offset.value.x}px ${viewport.offset.value.y}px`,
      backgroundSize: `${20 * viewport.zoom.value}px ${20 * viewport.zoom.value}px`,
      '--canvas-mono': mono,
      '--header-height': headerHeight + 'px',
      '--output-height': outputHeight + 'px',
      '--row-height': rowHeight + 'px',
    }"
    @mousedown="$event.button === 1 && $event.preventDefault()"
    @auxclick="$event.button === 1 && $event.preventDefault()"
    @pointerdown="dragCtrl.beginDrag($event)"
    @wheel="viewport.wheel"
    @dblclick.self="emit('add')"
    @dragenter="drop.onDragOver"
    @dragover="drop.onDragOver"
    @dragleave="drop.onDragLeave"
    @drop="drop.onDrop"
  >
    <div
      class="world"
      :style="{ transform: `translate(${viewport.offset.value.x}px,${viewport.offset.value.y}px) scale(${viewport.zoom.value})` }"
    >
      <CanvasWireLayer
        :wires="wires"
        :blended-wires="blendedWires"
        :loose-wire="wiring.looseWire.value"
        :pending-output="wiring.pending.value?.output"
        :selected-wire="wiring.selectedWire.value"
        :hovered-port="wiring.hoveredPort.value"
        :focused-port="wiring.focusedPort.value"
        @select-wire="wiring.selectWire"
        @hover-wire="wiring.hoveredWire.value = $event"
        @disconnect="wiring.disconnect"
      />
      <template v-for="node in graph.nodes" :key="node.id">
        <canvas
          v-if="isPreviewEnabled(node)"
          :ref="el => bindCanvas(node.id, el)"
          class="node-preview"
          role="img"
          :aria-label="nodeLabel(node) + '预览'"
          :data-preview-node="node.id"
          :class="{ 'moving-preview': dragCtrl.isMovingNode(node.id), 'compiling-preview': compilingNodes.has(node.id) }"
          :style="{
            left: viewport.previewPosition(node).x + 'px',
            top: viewport.previewPosition(node).y + 'px',
            width: previewSize + 'px',
            height: previewSize + 'px',
          }"
          @pointerdown.stop="dragCtrl.beginDrag($event, node)"
        />
        <CanvasNodeCard
          :node="node"
          :position="dragCtrl.position(node)"
          :selected="selectedIds.has(node.id)"
          :moving="dragCtrl.isMovingNode(node.id)"
          :input-rows="inputRows.get(node.id) ?? []"
          :connected-outputs="connectedOutputs.get(node.id)"
          :connected-inputs="inputSources.get(node.id)"
          :show-readout="readoutNodes.has(node.id)"
          :readout-text="readouts[node.id]"
          :pending-port="wiring.pending.value"
          :port-states="wiring.portStates"
          :driven-state-of="(key, param) => drivenParamState(node, key, param)"
          @begin-drag="dragCtrl.beginDrag($event, node)"
          @select-for-edit="selectForEdit(node)"
          @toggle-preview="togglePreview(node)"
          @hover-port="wiring.hoveredPort.value = $event"
          @focus-port="wiring.focusedPort.value = $event"
          @activate-port="wiring.activatePort"
          @start-port="wiring.startPort"
          @disconnect="wiring.disconnect(node.id, $event)"
          @edit-param="(key, value) => emit('edit-param', node.id, key, value)"
          @finish-edit="emit('finish-edit')"
          @nudge-node="(dx, dy) => nudgeNode(node, dx, dy)"
        />
      </template>
      <div
        v-if="drop.dropPreview.value"
        class="drop-ghost"
        aria-hidden="true"
        :style="{
          left: drop.dropPreview.value.x + 'px',
          top: drop.dropPreview.value.y + 'px',
          width: drop.dropPreview.value.width + 'px',
          height: drop.dropPreview.value.height + 'px',
          '--node-accent': drop.dropPreview.value.color,
        }"
      >
        <header class="drop-ghost-header">
          <Icon
            v-if="drop.dropPreview.value.kind"
            :name="definitionOf(drop.dropPreview.value.kind).icon ?? drop.dropPreview.value.kind"
            :size="15"
          />
          <strong>{{ drop.dropPreview.value.label }}</strong>
        </header>
      </div>
    </div>

    <div v-if="dragCtrl.marqueeStyle.value" class="selection-marquee" :style="dragCtrl.marqueeStyle.value" aria-hidden="true" />

    <CanvasToolbar
      :tool="dragCtrl.tool.value"
      :zoom="viewport.zoom.value"
      :notice="wiring.notice.value"
      :pending="wiring.pending.value"
      :compatible-count="wiring.compatibleCount.value"
      :selected-wire="wiring.selectedWire.value"
      @update:tool="dragCtrl.tool.value = $event"
      @zoom-out="viewport.setZoom(viewport.zoom.value / 1.2)"
      @zoom-reset="viewport.setZoom(1)"
      @zoom-in="viewport.setZoom(viewport.zoom.value * 1.2)"
      @fit="viewport.fit"
      @disconnect="wiring.disconnect"
    />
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
.dragging,
.dragging :deep(*) {
  cursor: grabbing !important;
}
.hand-tool,
.hand-tool :deep(.graph-node) {
  cursor: grab;
}
.wiring,
.wiring :deep(.port) {
  cursor: crosshair;
}
.marqueeing,
.marqueeing :deep(*) {
  cursor: crosshair !important;
}
.selection-marquee {
  position: absolute;
  z-index: 4;
  pointer-events: none;
  box-sizing: border-box;
  border: 1px solid #8ed9bf;
  border-radius: 3px;
  background: #8ed9bf1f;
  box-shadow: 0 0 0 1px #0c131144;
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
</style>
