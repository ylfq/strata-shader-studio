<script setup lang="ts">
/**
 * 画布中的单个节点卡片组件。
 * 渲染节点标题栏、预览开关、标量实时读数、输出/输入端口圆点与内联参数控件，
 * 并支持端口类型悬浮提示（`v-port-tip`）以及方向键微调节点坐标。
 */

import {
  definitionOf,
  isPreviewEnabled,
  nodeEn,
  nodeLabel,
  outputsOf,
  portTypeExprOf,
  type GNode,
  type Param,
  type ParamValue,
  type PortType,
} from '../graph'
import type { DrivenParamState } from '../editor/DrivenValues'
import { portTypes } from '../editor/PortTypes'
import type { Point } from '../editor/WirePath'
import { cardHeight, cardWidth } from '../editor/canvas/CanvasLayout'
import { vPortTip } from '../editor/canvas/PortTooltip'
import { samePort, type Port } from '../editor/canvas/WireConnections'
import type { PortVisualStates } from '../editor/canvas/useCanvasWiring'
import Icon from './Icon.vue'
import NodeParamField from './NodeParamField.vue'

/** 节点输入端口及其对应内联参数定义。 */
export interface NodeInputRow {
  key: string
  label: string
  type: PortType
  param: Param | undefined
}

const props = defineProps<{
  node: GNode
  position: Point
  selected: boolean
  moving: boolean
  inputRows: readonly NodeInputRow[]
  connectedOutputs: ReadonlySet<string | undefined> | undefined
  connectedInputs: ReadonlyMap<string, unknown> | undefined
  showReadout: boolean
  readoutText: string | undefined
  pendingPort: Port | undefined
  portStates: (port: Port) => PortVisualStates
  drivenStateOf: (key: string, param: Param) => DrivenParamState | undefined
}>()

const emit = defineEmits<{
  'begin-drag': [event: PointerEvent]
  'select-for-edit': []
  'toggle-preview': []
  'hover-port': [port: Port | undefined]
  'focus-port': [port: Port | undefined]
  'activate-port': [port: Port]
  'start-port': [event: PointerEvent, port: Port]
  disconnect: [inputKey: string]
  'edit-param': [key: string, value: ParamValue]
  'finish-edit': []
  'nudge-node': [dx: number, dy: number]
}>()

function outputPortTipType(portKey?: string) {
  return portTypeExprOf(props.node, 'out', portKey)
}

function inputPortTipType(portKey: string) {
  return portTypeExprOf(props.node, 'in', portKey)
}

function outputPortLabel(port: { key?: string; label: string; type: PortType }): string {
  return port.key ? port.label : portTypes[port.type].short
}

/** 处理节点卡片聚焦时的回车选中与方向键微移（按住 Shift 步长 32px，默认 8px）。 */
function onNodeKeydown(event: KeyboardEvent): void {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter') {
    emit('select-for-edit')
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
    const amount = event.shiftKey ? 32 : 8
    emit('nudge-node', amount * d.x, amount * d.y)
  }
}
</script>

<template>
  <section
    class="graph-node"
    tabindex="0"
    :data-node-id="node.id"
    :class="{ selected, moving }"
    :aria-label="nodeLabel(node)"
    :style="{
      left: position.x + 'px',
      top: position.y + 'px',
      width: cardWidth(node) + 'px',
      height: cardHeight(node) + 'px',
      '--node-accent': definitionOf(node.kind).color,
    }"
    @pointerdown.stop="emit('begin-drag', $event)"
    @focus.self="emit('select-for-edit')"
    @keydown="onNodeKeydown"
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
        @pointerdown="$event.button === 0 && $event.stopPropagation()"
        @click.stop="emit('toggle-preview')"
      >
        <Icon :name="isPreviewEnabled(node) ? 'eye' : 'eye-off'" :size="15" />
      </button>
    </header>

    <div v-for="port in outputsOf(node)" :key="port.key ?? 'output'" class="output-row">
      <span v-if="!port.key && definitionOf(node.kind).formula" class="formula">{{
        definitionOf(node.kind).formula
      }}</span>
      <span v-if="!port.key && showReadout" class="scalar-value" :aria-label="nodeLabel(node) + '当前值'">
        {{ readoutText ?? '…' }}
      </span>
      <button
        type="button"
        class="port output-port"
        :data-port-node="node.id"
        :data-output="port.key"
        :data-port-type="port.type"
        :class="portStates({ id: node.id, output: port.key })"
        :aria-pressed="samePort(pendingPort, { id: node.id, output: port.key })"
        v-port-tip="{
          type: port.type,
          label: outputPortLabel(port),
          direction: '输出',
          typeExpr: outputPortTipType(port.key)?.expr,
          clause: outputPortTipType(port.key)?.clause,
        }"
        :style="{ '--port-color': portTypes[port.type].color }"
        :aria-label="nodeLabel(node) + '输出' + outputPortLabel(port)"
        @pointerenter="emit('hover-port', { id: node.id, output: port.key })"
        @pointerleave="emit('hover-port', undefined)"
        @focus="emit('focus-port', { id: node.id, output: port.key })"
        @blur="emit('focus-port', undefined)"
        @click="!$event.detail && emit('activate-port', { id: node.id, output: port.key })"
        @pointerdown="emit('start-port', $event, { id: node.id, output: port.key })"
        @keydown.enter.prevent="emit('activate-port', { id: node.id, output: port.key })"
        @keydown.space.prevent="emit('activate-port', { id: node.id, output: port.key })"
      >
        <span v-if="port.key" class="component-key">{{ port.label }}</span>
        <template v-else>{{ outputPortLabel(port) }}</template>
        <i :class="{ connected: connectedOutputs?.has(port.key) }" />
      </button>
    </div>

    <div class="ports">
      <div
        v-for="port in inputRows"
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
          :aria-pressed="samePort(pendingPort, { id: node.id, input: port.key })"
          v-port-tip="{
            type: port.type,
            label: port.label,
            direction: '输入',
            typeExpr: inputPortTipType(port.key)?.expr,
            clause: inputPortTipType(port.key)?.clause,
          }"
          :style="{ '--port-color': portTypes[port.type].color }"
          :aria-label="nodeLabel(node) + '输入' + port.label"
          @pointerenter="emit('hover-port', { id: node.id, input: port.key })"
          @pointerleave="emit('hover-port', undefined)"
          @focus="emit('focus-port', { id: node.id, input: port.key })"
          @blur="emit('focus-port', undefined)"
          @pointerdown="emit('start-port', $event, { id: node.id, input: port.key })"
          @click="!$event.detail && emit('activate-port', { id: node.id, input: port.key })"
          @keydown.enter.prevent="emit('activate-port', { id: node.id, input: port.key })"
          @keydown.space.prevent="emit('activate-port', { id: node.id, input: port.key })"
          @contextmenu.prevent.stop="emit('disconnect', port.key)"
        >
          <i :class="{ connected: connectedInputs?.has(port.key) }" />
          <template v-if="!port.param">{{ port.label }}</template>
        </button>
        <span
          v-if="port.param"
          class="param-slot"
          @pointerdown.capture="$event.button === 0 && emit('select-for-edit')"
          @focusin="emit('select-for-edit')"
          @contextmenu.prevent.stop="emit('disconnect', port.key)"
        >
          <NodeParamField
            :key="node.kind + ':' + (node.signature ?? '')"
            :node="node"
            :param="port.param"
            :label="port.label"
            :driven-state="drivenStateOf(port.key, port.param)"
            @change="emit('edit-param', port.key, $event)"
            @finish="emit('finish-edit')"
          />
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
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
.graph-node.moving {
  cursor: grabbing !important;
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
.port:focus-visible {
  outline: 1px solid var(--port-color);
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
.port-incompatible {
  opacity: 0.24;
  filter: saturate(0.25);
  cursor: not-allowed;
  transition: opacity 0.14s ease;
}
.port-incompatible:hover,
.port-incompatible:focus-visible {
  background: transparent;
}
.port-incompatible:hover i,
.port-incompatible:focus-visible i {
  box-shadow: none;
}
@media (pointer: coarse) {
  .port {
    min-width: 44px;
  }
}
</style>
