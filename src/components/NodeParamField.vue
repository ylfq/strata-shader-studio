<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { definitionOf, type GNode, type ParamValue, type Param } from '../graph'
import TupleField from './TupleField.vue'
import { normalizeNumber } from '../editor/parameters'
import Icon from './Icon.vue'

const props = defineProps<{ node: GNode; param: Param; driven: boolean }>()
const emit = defineEmits<{ change: [value: ParamValue]; finish: [] }>()
const name = computed(() => definitionOf(props.node.kind).label + ' · ' + props.param.label)
const current = computed(() => props.node.params[props.param.key])
const field = ref<HTMLInputElement>()
const draft = ref(String(current.value ?? ''))
const title = computed(() =>
  props.driven
    ? name.value + '已连接。断开后使用本地值 ' + current.value
    : name.value +
      (props.param.type === 'color'
        ? '，点击选择颜色'
        : props.param.type === 'tuple'
          ? '，点击编辑分量'
          : '，按回车确认'),
)

watch([current, () => props.node.id, () => props.param.key, () => props.driven], () => {
  draft.value = String(current.value ?? '')
})

// 编辑期间允许暂时为空或只有负号，提交时再按参数范围和分量类型校正。
function commitNumber(): void {
  if (!field.value || props.driven || props.param.type !== 'range') return
  const value = normalizeNumber(props.param, field.value.valueAsNumber)
  draft.value = String(value ?? current.value)
  field.value.value = draft.value
  if (value !== null && value !== current.value) emit('change', value)
}

function commitColor(event: Event): void {
  if (!(event.currentTarget instanceof HTMLInputElement)) return
  const value = event.currentTarget.value
  if (!props.driven && /^#[0-9a-f]{6}$/i.test(value) && value !== current.value) emit('change', value)
}
function cancelNumber(): void {
  if (!field.value) return
  field.value.value = draft.value = String(current.value)
  field.value.blur()
}

// 结束一次编辑事务。颜色选择器会连续触发 input，最终的 change 才提交历史边界。
function finishColor(event: Event): void {
  commitColor(event)
  emit('finish')
}

function finishNumber(): void {
  commitNumber()
  emit('finish')
}

function commitTuple(value: number[]): void {
  emit('change', value)
  emit('finish')
}
</script>

<template>
  <span
    class="node-param-field"
    :class="{ driven, swatch: param.type === 'color' }"
    :title="title"
    @pointerdown.stop
    @mousedown.stop
    @click.stop
    @dblclick.stop
    @wheel.stop
    @keydown.stop
    @keyup.stop
  >
    <TupleField
      v-if="param.type === 'tuple' && Array.isArray(current)"
      :type="param.valueType"
      :value="current"
      :label="name"
      :disabled="driven"
      @change="commitTuple"
    />
    <input
      v-else-if="param.type === 'color'"
      type="color"
      :value="String(current)"
      :disabled="driven"
      :aria-label="name + (driven ? '（已连接）' : '')"
      @input="commitColor"
      @change="finishColor"
    />
    <input
      v-else-if="param.type === 'range'"
      ref="field"
      type="number"
      :value="draft"
      :disabled="driven"
      :min="param.softRange ? undefined : param.min"
      :max="param.softRange ? undefined : param.max"
      :step="param.softRange ? 'any' : param.step"
      :aria-label="name + (driven ? '（已连接）' : '')"
      @input="draft = field?.value ?? draft"
      @change="commitNumber"
      @blur="finishNumber"
      @keydown.enter.prevent="field?.blur()"
      @keydown.esc.prevent="cancelNumber"
    />
    <Icon v-if="driven" class="linked-icon" name="link" :size="10" />
  </span>
</template>

<style scoped>
.node-param-field {
  display: inline-flex;
  align-items: center;
  position: relative;
  flex: 0 1 59px;
  width: 59px;
  min-width: 30px;
  max-width: 64px;
  height: 20px;
}
.node-param-field input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0 5px;
  margin: 0;
  border: 1px solid #424a48;
  border-radius: 4px;
  background: #212624;
  color: #e4ebe7;
  font: 11px/1 var(--canvas-mono, monospace);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.node-param-field input[type='number'] {
  appearance: textfield;
  -moz-appearance: textfield;
}
.node-param-field input::-webkit-inner-spin-button,
.node-param-field input::-webkit-outer-spin-button {
  appearance: none;
  margin: 0;
}
.node-param-field input:focus-visible {
  outline: 1px solid #9be5cb;
  outline-offset: 0;
  border-color: #9be5cb;
}
.node-param-field input[type='color'] {
  padding: 2px 3px;
  cursor: pointer;
}
.node-param-field input[type='color']::-webkit-color-swatch-wrapper {
  padding: 0;
}
.node-param-field input[type='color']::-webkit-color-swatch {
  border: 0;
  border-radius: 2px;
}
.node-param-field input[type='color']::-moz-color-swatch {
  border: 0;
  border-radius: 2px;
}
.node-param-field.driven input {
  background: #252c29;
  border-color: #3a4540;
  color: #a6b4ac;
  padding-left: 17px;
  cursor: default;
  opacity: 1;
}
.linked-icon {
  position: absolute;
  left: 4px;
  color: #a6c6b8;
  pointer-events: none;
}
</style>
