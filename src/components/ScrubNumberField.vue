<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { formatScalarReadout } from '../gpu'
import { normalizeLane, type ScalarType } from '../math/types'
import { normalizeNumber } from '../editor/parameters'

const props = withDefaults(
  defineProps<{
    value: number
    label: string
    inlineLabel?: string
    valueType?: ScalarType
    min?: number
    max?: number
    step?: number
    softRange?: boolean
    showFill?: boolean
    ariaLabel?: string | undefined
    title?: string | undefined
  }>(),
  {
    valueType: 'scalar',
    step: 0.01,
    softRange: true,
    showFill: false,
  },
)

const emit = defineEmits<{ change: [value: number]; finish: [] }>()

const inputEl = ref<HTMLInputElement>()
const editing = ref(false)
const scrubbing = ref(false)
const draft = ref('')

let dragState: {
  pointerId: number
  startX: number
  startValue: number
  barWidth: number
  moved: boolean
} | null = null

const isFloat = computed(() => props.valueType === 'scalar')
const formatted = computed(() => {
  if (isFloat.value) return formatScalarReadout(props.value)
  return Number.isFinite(props.value) ? String(Math.trunc(props.value)) : '0'
})

const fillPercent = computed(() => {
  if (!props.showFill || props.softRange || props.min === undefined || props.max === undefined) return null
  if (props.max <= props.min) return null
  const pct = Math.max(0, Math.min(100, ((props.value - props.min) / (props.max - props.min)) * 100))
  return pct + '%'
})

const displayTitle = computed(() => props.title || undefined)

watch(
  () => props.value,
  next => {
    if (!editing.value) draft.value = String(next)
  },
)

function sanitize(raw: number): number | null {
  if (!Number.isFinite(raw)) return null
  if (props.min !== undefined && props.max !== undefined) {
    return normalizeNumber(
      {
        key: '',
        label: props.label,
        type: 'range',
        valueType: props.valueType,
        min: props.min,
        max: props.max,
        step: props.step,
        softRange: props.softRange,
      },
      raw,
    )
  }
  if (!Number.isFinite(Math.fround(raw))) return null
  return normalizeLane(raw, props.valueType)
}

function scrubDelta(dx: number, barWidth: number, fine: boolean): number {
  const scale = fine ? 0.1 : 1
  if (props.valueType === 'bool') {
    const stepPx = 24 / scale
    return Math.round(dx / stepPx)
  }
  const effectiveWidth = Math.max(120, barWidth)
  if (!props.softRange && props.min !== undefined && props.max !== undefined && props.max > props.min) {
    // 有界范围按控件实际宽度 1:1 映射进度条，拖动距离与填充边缘保持同步。
    return (dx / effectiveWidth) * (props.max - props.min) * scale
  }
  if (props.valueType === 'int' || props.valueType === 'uint') {
    const pxPerStep = 8 / scale
    return Math.round(dx / pxPerStep) * Math.max(1, Math.round(props.step))
  }
  let perPx: number
  if (props.step >= 1) {
    const span = props.min !== undefined && props.max !== undefined ? props.max - props.min : 100
    perPx = span >= 200 ? 0.5 : 0.25
  } else {
    perPx = 0.01
  }
  return dx * perPx * scale
}

function computeScrubbedValue(startValue: number, dx: number, barWidth: number, fine: boolean): number | null {
  const raw = startValue + scrubDelta(dx, barWidth, fine)
  if (!Number.isFinite(raw)) return null
  if (isFloat.value && props.softRange) {
    const rounded = Number(raw.toFixed(2))
    const clean = Object.is(rounded, -0) ? 0 : rounded
    return sanitize(clean)
  }
  const normalized = sanitize(raw)
  if (normalized === null) return null
  if (isFloat.value) {
    const rounded = Number(normalized.toFixed(2))
    return Object.is(rounded, -0) ? 0 : rounded
  }
  return normalized
}

function enterEdit(initialText?: string): void {
  editing.value = true
  draft.value = initialText !== undefined ? initialText : String(props.value)
  void nextTick(() => {
    const el = inputEl.value
    if (!el) return
    el.focus()
    if (initialText === undefined) el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
  })
}

function commitEdit(): void {
  if (!editing.value) return
  const text = (inputEl.value?.value ?? draft.value).trim()
  const parsed = text === '' ? Number.NaN : Number(text)
  const next = sanitize(parsed)
  editing.value = false
  if (next !== null && !Object.is(next, props.value)) {
    emit('change', next)
  }
  emit('finish')
}

function cancelEdit(): void {
  editing.value = false
  draft.value = String(props.value)
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || editing.value) return
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  event.preventDefault()
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startValue: props.value,
    barWidth: target.getBoundingClientRect().width,
    moved: false,
  }
  target.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragState || dragState.pointerId !== event.pointerId) return
  const dx = event.clientX - dragState.startX
  if (!dragState.moved) {
    if (Math.abs(dx) < 3) return
    dragState.moved = true
    scrubbing.value = true
  }
  const next = computeScrubbedValue(dragState.startValue, dx, dragState.barWidth, event.shiftKey)
  if (next !== null && !Object.is(next, props.value)) {
    emit('change', next)
  }
}

function endPointer(event: PointerEvent, cancelled = false): void {
  if (!dragState || dragState.pointerId !== event.pointerId) return
  const target = event.currentTarget
  if (target instanceof HTMLElement && target.hasPointerCapture(event.pointerId)) {
    target.releasePointerCapture(event.pointerId)
  }
  const wasMoved = dragState.moved
  dragState = null
  scrubbing.value = false
  if (wasMoved) {
    emit('finish')
  } else if (!cancelled) {
    enterEdit()
  }
}

function onDisplayKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    enterEdit()
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    event.preventDefault()
    const dir = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1
    const baseStep = isFloat.value ? (event.shiftKey ? 0.01 : Math.max(0.01, props.step)) : Math.max(1, props.step)
    const raw = props.value + dir * baseStep
    const next = sanitize(isFloat.value ? Number(raw.toFixed(2)) : raw)
    if (next !== null && !Object.is(next, props.value)) {
      emit('change', next)
      emit('finish')
    }
    return
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && /^[0-9.\-+]$/.test(event.key)) {
    event.preventDefault()
    enterEdit(event.key)
  }
}
</script>

<template>
  <span class="scrub-field" :class="{ editing, scrubbing, 'has-label': inlineLabel !== undefined }">
    <input
      v-if="editing"
      ref="inputEl"
      type="text"
      :inputmode="isFloat ? 'decimal' : 'numeric'"
      autocomplete="off"
      spellcheck="false"
      class="scrub-input"
      :value="draft"
      :aria-label="ariaLabel ?? label"
      @input="draft = inputEl?.value ?? draft"
      @blur="commitEdit"
      @keydown.enter.prevent="inputEl?.blur()"
      @keydown.esc.prevent="cancelEdit"
    />
    <span
      v-else
      class="scrub-display"
      :class="{ filled: fillPercent !== null }"
      role="spinbutton"
      tabindex="0"
      :title="displayTitle"
      :aria-label="ariaLabel ?? label"
      :aria-valuenow="value"
      :aria-valuemin="softRange ? undefined : min"
      :aria-valuemax="softRange ? undefined : max"
      :style="fillPercent !== null ? { '--fill': fillPercent } : undefined"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="endPointer($event)"
      @pointercancel="endPointer($event, true)"
      @keydown="onDisplayKeydown"
    >
      <span v-if="inlineLabel !== undefined" class="scrub-label">{{ inlineLabel }}</span>
      <span class="scrub-value">{{ formatted }}</span>
    </span>
  </span>
</template>

<style scoped>
.scrub-field {
  display: inline-flex;
  align-items: center;
  width: 100%;
  height: 100%;
  min-width: 0;
}
.scrub-display,
.scrub-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: var(--scrub-padding, 0 8px);
  margin: 0;
  border: 1px solid var(--scrub-border, #2b2f30);
  border-radius: var(--scrub-radius, 4px);
  background: var(--scrub-bg, #363b3c);
  color: var(--scrub-color, #ebefed);
  font: inherit;
  box-shadow: inset 0 1px 0 #ffffff0a;
}
.scrub-display {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  line-height: 1.4;
  overflow: hidden;
  cursor: ew-resize;
  user-select: none;
  touch-action: none;
  transition:
    background-color 0.1s ease,
    border-color 0.1s ease;
}
.scrub-field.has-label .scrub-display {
  justify-content: space-between;
}
.scrub-label {
  font-family: 'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', sans-serif;
  line-height: 1.4;
  color: var(--scrub-label-color, #dce3df);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.scrub-value {
  font-family: var(--scrub-mono, var(--canvas-mono, var(--mono, monospace)));
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  color: var(--scrub-value-color, #f1f6f3);
  white-space: nowrap;
  flex-shrink: 0;
}
.scrub-display.filled {
  background: linear-gradient(
    to right,
    var(--scrub-fill, #3c7460) 0 var(--fill),
    var(--scrub-bg, #363b3c) var(--fill) 100%
  );
}
.scrub-display:hover {
  background: var(--scrub-bg-hover, #404647);
  border-color: var(--scrub-border-hover, #4e5658);
}
.scrub-display.filled:hover {
  background: linear-gradient(
    to right,
    var(--scrub-fill-hover, #47866f) 0 var(--fill),
    var(--scrub-bg-hover, #404647) var(--fill) 100%
  );
}
.scrub-field.scrubbing .scrub-display {
  border-color: #7ccdb0;
}
.scrub-field.scrubbing .scrub-display.filled {
  background: linear-gradient(
    to right,
    var(--scrub-fill-active, #4d9178) 0 var(--fill),
    var(--scrub-bg-hover, #404647) var(--fill) 100%
  );
}
.scrub-display:focus-visible,
.scrub-input:focus-visible {
  outline: 1px solid #9be5cb;
  outline-offset: -1px;
  border-color: #9be5cb;
}
.scrub-input {
  background: #171b1c;
  border-color: #7ccdb0;
  color: #f4faf6;
  font-family: var(--scrub-mono, var(--canvas-mono, var(--mono, monospace)));
  font-variant-numeric: tabular-nums;
  text-align: right;
  box-shadow: none;
}
</style>
