<script setup lang="ts">
import { computed } from 'vue'
import {
  definitionOf,
  formatSignature,
  nodeEn,
  nodeLabel,
  nodeSignature,
  overloadSignatures,
  paramsOf,
  type GNode,
  type ParamValue,
  type RangeParam,
} from '../graph'
import { laneType, matrixSize, typeName } from '../math/types'
import { formatTupleLane, type DrivenParamState } from '../editor/drivenValues'
import Icon from './Icon.vue'
import ScrubNumberField from './ScrubNumberField.vue'
import TupleField from './TupleField.vue'

const props = defineProps<{
  current: GNode | undefined
  drivenInputs: ReadonlySet<string>
  drivenStates: ReadonlyMap<string, DrivenParamState>
  compatibleSignatures: ReadonlySet<string>
}>()
const emit = defineEmits<{
  edit: [id: string, key: string, value: ParamValue]
  'change-signature': [id: string, signatureId: string]
  finish: []
  reset: []
  remove: []
}>()

const activeParams = computed(() => (props.current ? paramsOf(props.current) : []))
const activeSig = computed(() => (props.current ? nodeSignature(props.current) : undefined))
const activeSignatureText = computed(() => (activeSig.value ? formatSignature(activeSig.value) : ''))
const selectableSignatures = computed(() => {
  const node = props.current
  if (!node) return []
  const def = definitionOf(node.kind)
  if ((!def.library?.component && !def.signatureSelectable) || def.signatures.length <= 1) return []
  return def.signatures.map(sig => {
    const label =
      def.group === '变换'
        ? sig.id === 'mat3' || sig.id === 'uv'
          ? `二维空间 · ${typeName(sig.output ?? 'uv')}`
          : `三维空间 · ${typeName(sig.output ?? 'color')}`
        : def.group === '噪声'
          ? sig.id === 'uv'
            ? '二维 (vec2)'
            : '三维 (vec3)'
          : typeName(sig.output ?? sig.previewType ?? 'scalar')
    return {
      id: sig.id,
      label,
      disabled: !props.compatibleSignatures.has(sig.id),
    }
  })
})
const inferredSignature = computed(() => {
  const node = props.current
  if (!node) return ''
  return overloadSignatures(node.kind, node.signature).length > 1 ? activeSignatureText.value : ''
})
const description = computed(() => {
  const node = props.current
  if (!node) return ''
  const def = definitionOf(node.kind)
  return def.description || (inferredSignature.value ? '' : def.library ? activeSignatureText.value : '')
})

function changeSignature(event: Event): void {
  const select = event.currentTarget
  if (props.current && select instanceof HTMLSelectElement) {
    emit('change-signature', props.current.id, select.value)
  }
}

function param(key: string, value: ParamValue): void {
  if (props.current) emit('edit', props.current.id, key, value)
}

function editColorInput(key: string, event: Event): void {
  const input = event.currentTarget
  if (input instanceof HTMLInputElement) {
    param(key, input.value)
  }
}

function tupleValue(value: ParamValue | undefined): number[] {
  if (!Array.isArray(value)) throw new Error('向量或矩阵缺少分量')
  return value
}

function commitTuple(key: string, value: number[]): void {
  param(key, value)
  emit('finish')
}

function editTupleLane(key: string, index: number, value: number): void {
  const current = props.current?.params[key]
  if (!Array.isArray(current)) return
  const next = current.slice()
  next[index] = value
  param(key, next)
}

function toggleBoolLane(key: string, index: number): void {
  const current = props.current?.params[key]
  if (!Array.isArray(current)) return
  const next = current.slice()
  next[index] = next[index] ? 0 : 1
  param(key, next)
  emit('finish')
}

function axisLabel(index: number): string {
  return 'XYZW'[index] ?? String(index + 1)
}

function drivenStateOf(key: string): DrivenParamState | undefined {
  return props.drivenStates.get(key)
}

function drivenRangeText(state: DrivenParamState): string {
  if (state.kind === 'scalar') return state.text
  if (state.kind === 'spatial') return 'f(uv)'
  return '…'
}

function drivenFillStyle(field: RangeParam): Record<string, string> | undefined {
  const state = props.drivenStates.get(field.key)
  if (!state || field.softRange || state.kind !== 'scalar' || !Number.isFinite(state.value) || field.max <= field.min)
    return undefined
  const pct = Math.max(0, Math.min(100, ((state.value - field.min) / (field.max - field.min)) * 100))
  return { '--fill': pct + '%' }
}

function drivenTupleValues(key: string): number[] | null {
  const state = props.drivenStates.get(key)
  return state?.kind === 'tuple' ? state.value : null
}

function drivenColorHex(key: string): string | null {
  const state = props.drivenStates.get(key)
  return state?.kind === 'color' ? state.hex : null
}
</script>
<template>
  <section class="properties">
    <header class="sub-head">
      <div class="title-pair">
        <div class="eyebrow">INSPECTOR</div>
        <h2>节点属性</h2>
      </div>
      <Icon name="sliders" :size="17" class="muted" />
    </header>
    <template v-if="current">
      <div class="selected-node">
        <span class="selected-icon kind-icon" :style="{ '--node-color': definitionOf(current.kind).color }">
          <Icon :name="definitionOf(current.kind).icon ?? current.kind" :size="20" />
        </span>
        <div>
          <strong>{{ nodeLabel(current) }}</strong>
          <small>{{ nodeEn(current) }}</small>
        </div>
        <span class="selected-id">{{ definitionOf(current.kind).group }}</span>
      </div>
      <p v-if="description" class="node-description">{{ description }}</p>
      <p v-if="inferredSignature" class="node-description" aria-live="polite">
        自动推断
        <code>{{ inferredSignature }}</code>
      </p>
      <label v-if="selectableSignatures.length" class="signature-line">
        <span>目标类型</span>
        <select :value="activeSig?.id" aria-label="目标类型" @change="changeSignature">
          <option v-for="sig in selectableSignatures" :key="sig.id" :value="sig.id" :disabled="sig.disabled">
            {{ sig.label }}
          </option>
        </select>
      </label>
      <template v-if="activeParams.length">
        <div class="param-title">
          <strong>参数</strong>
          <button class="reset" title="恢复默认参数" @click="$emit('reset')">
            <Icon name="reset" :size="12" />
            重置
          </button>
        </div>
        <div class="blender-param-list">
          <div
            v-for="f in activeParams"
            :key="current.id + ':' + (current.signature ?? '') + ':' + f.key"
            class="parameter"
            :class="{ driven: drivenInputs.has(f.key) }"
            :title="f.description || undefined"
          >
            <template v-if="f.type === 'range'">
              <div
                v-if="drivenStateOf(f.key)"
                class="blender-prop-bar driven-bar"
                :class="{ filled: drivenFillStyle(f) !== undefined, spatial: drivenStateOf(f.key)?.kind === 'spatial' }"
                :style="drivenFillStyle(f)"
                :aria-label="f.label + '实时值'"
              >
                <span class="bar-left">
                  <span>{{ f.label }}</span>
                </span>
                <span class="bar-value">{{ drivenRangeText(drivenStateOf(f.key)!) }}</span>
              </div>
              <div v-else class="blender-prop-bar">
                <ScrubNumberField
                  :value="Number(current.params[f.key] ?? 0)"
                  :label="f.label"
                  :inline-label="f.label"
                  :value-type="f.valueType ?? 'scalar'"
                  :min="f.min"
                  :max="f.max"
                  :step="f.step"
                  :soft-range="Boolean(f.softRange)"
                  :show-fill="!f.softRange"
                  :aria-label="f.label + '数值'"
                  :title="f.description"
                  @change="param(f.key, $event)"
                  @finish="$emit('finish')"
                />
              </div>
            </template>

            <template v-else-if="f.type === 'tuple'">
              <template v-if="matrixSize(f.valueType)">
                <template v-if="drivenStateOf(f.key)">
                  <div v-if="drivenTupleValues(f.key)" class="blender-prop-bar">
                    <TupleField
                      :type="f.valueType"
                      :value="drivenTupleValues(f.key)!"
                      :label="f.label"
                      :inline-label="f.label"
                      :title="f.description"
                      readonly
                    />
                  </div>
                  <div
                    v-else
                    class="blender-prop-bar driven-bar"
                    :class="{ spatial: drivenStateOf(f.key)?.kind === 'spatial' }"
                  >
                    <span class="bar-left">
                      <span>{{ f.label }}</span>
                    </span>
                    <span class="bar-value">{{ drivenStateOf(f.key)?.kind === 'spatial' ? 'f(uv)' : '…' }}</span>
                  </div>
                </template>
                <div v-else class="blender-prop-bar">
                  <TupleField
                    :type="f.valueType"
                    :value="tupleValue(current.params[f.key])"
                    :label="f.label"
                    :inline-label="f.label"
                    :title="f.description"
                    @change="commitTuple(f.key, $event)"
                  />
                </div>
              </template>
              <template v-else>
                <div class="vector-group-head">
                  <span>{{ f.label }}</span>
                  <span v-if="drivenInputs.has(f.key)" class="driven-badge">连线驱动</span>
                </div>
                <div
                  v-if="drivenStateOf(f.key) && !drivenTupleValues(f.key)"
                  class="blender-prop-bar driven-bar"
                  :class="{ spatial: drivenStateOf(f.key)?.kind === 'spatial' }"
                >
                  <span class="bar-left">
                    <span>{{ f.label }}</span>
                  </span>
                  <span class="bar-value">{{ drivenStateOf(f.key)?.kind === 'spatial' ? 'f(uv)' : '…' }}</span>
                </div>
                <div v-else class="blender-vector-stack">
                  <template v-if="drivenTupleValues(f.key)">
                    <div
                      v-for="(val, i) in drivenTupleValues(f.key)!"
                      :key="i"
                      class="blender-prop-bar driven-bar"
                    >
                      <span class="bar-left">
                        <span>{{ axisLabel(i) }}</span>
                      </span>
                      <span class="bar-value">{{ formatTupleLane(val, laneType(f.valueType)) }}</span>
                    </div>
                  </template>
                  <template v-else>
                    <template v-for="(val, i) in tupleValue(current.params[f.key])" :key="i">
                      <button
                        v-if="laneType(f.valueType) === 'bool'"
                        type="button"
                        class="blender-prop-bar bool-bar"
                        :class="{ active: !!val }"
                        :aria-pressed="!!val"
                        @click="toggleBoolLane(f.key, i)"
                      >
                        <span class="bar-left"><span>{{ axisLabel(i) }}</span></span>
                        <span class="bar-value">{{ val ? 'true' : 'false' }}</span>
                      </button>
                      <div v-else class="blender-prop-bar">
                        <ScrubNumberField
                          :value="val"
                          :label="f.label + ' ' + axisLabel(i)"
                          :inline-label="axisLabel(i)"
                          :value-type="laneType(f.valueType)"
                          :step="laneType(f.valueType) === 'scalar' ? 0.01 : 1"
                          :title="f.description"
                          soft-range
                          @change="editTupleLane(f.key, i, $event)"
                          @finish="$emit('finish')"
                        />
                      </div>
                    </template>
                  </template>
                </div>
              </template>
            </template>

            <template v-else>
              <template v-if="drivenStateOf(f.key)">
                <div v-if="drivenColorHex(f.key)" class="blender-color-row driven">
                  <span class="bar-left">
                    <span>{{ f.label }}</span>
                  </span>
                  <span class="inspector-color-control">
                    <span class="color-hex">{{ drivenColorHex(f.key) }}</span>
                    <span class="color-preview-swatch" :style="{ background: drivenColorHex(f.key)! }" />
                  </span>
                </div>
                <div
                  v-else
                  class="blender-prop-bar driven-bar"
                  :class="{ spatial: drivenStateOf(f.key)?.kind === 'spatial' }"
                >
                  <span class="bar-left">
                    <span>{{ f.label }}</span>
                  </span>
                  <span class="bar-value">{{ drivenStateOf(f.key)?.kind === 'spatial' ? 'f(uv)' : '…' }}</span>
                </div>
              </template>
              <label v-else class="blender-color-row">
                <span class="bar-left">{{ f.label }}</span>
                <span class="inspector-color-control">
                  <span class="color-hex">{{ current.params[f.key] }}</span>
                  <input
                    type="color"
                    :aria-label="f.label"
                    :value="String(current.params[f.key])"
                    @input="editColorInput(f.key, $event)"
                    @change="$emit('finish')"
                  />
                </span>
              </label>
            </template>
          </div>
        </div>
      </template>
      <div v-else-if="current.kind === 'output'" class="output-note">
        <Icon name="link" :size="15" />
        {{ drivenInputs.size > 0 ? '已连接到材质预览' : '连接颜色或强度以显示纹理' }}
      </div>
      <button v-if="current.kind !== 'output'" class="remove-node" @click="$emit('remove')">
        <Icon name="trash" :size="13" />
        删除节点
      </button>
    </template>
    <p v-else class="empty-text">选择画布中的节点以查看参数。</p>
  </section>
</template>
