<script setup lang="ts">
import { computed, ref } from 'vue'
import { laneType, matrixDims, typeName, validLane, type VectorType, type MatrixType } from '../math/types'

const props = defineProps<{ type: VectorType | MatrixType; value: number[]; label: string; disabled?: boolean }>()
const emit = defineEmits<{ change: [value: number[]] }>()
const dialog = ref<HTMLDialogElement>()
const draft = ref<number[]>([])
const dims = computed(() => matrixDims(props.type))
const lane = computed(() => laneType(props.type))
const valid = computed(
  () => draft.value.length === props.value.length && draft.value.every(n => validLane(n, props.type)),
)
const summary = computed(() => {
  if (dims.value) return dims.value.join('×') + ' 矩阵'
  return props.value.map(n => (lane.value === 'bool' ? (n ? 'T' : 'F') : Number(n.toPrecision(4)))).join(', ')
})

// 一次提交整个向量或矩阵，取消对话框时丢弃本次草稿。
function open(): void {
  if (props.disabled) return
  draft.value = props.value.slice()
  dialog.value?.showModal()
}

function editLane(index: number, event: Event): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  draft.value[index] = lane.value === 'bool' ? Number(input.checked) : input.valueAsNumber
}

function save(): void {
  if (props.disabled || !valid.value) return
  emit('change', draft.value.slice())
  dialog.value?.close()
}

// 矩阵按列连续存放，每列有 rows 个分量，与着色器构造函数的顺序一致。
function laneLabel(index: number): string {
  if (!dims.value) return 'XYZW'[index] ?? String(index + 1)
  const rows = dims.value[1]
  return `列 ${1 + Math.floor(index / rows)} · 行 ${1 + (index % rows)}`
}
</script>
<template>
  <button
    class="tuple-open"
    type="button"
    :disabled="disabled"
    :title="typeName(type) + ' · ' + value.join(', ')"
    :aria-label="'编辑' + label + '分量'"
    @click.stop="open"
  >
    {{ summary }}
  </button>
  <Teleport to="body">
    <dialog ref="dialog" class="tuple-dialog" :aria-label="label + '分量'" @keydown.stop @click.stop @pointerdown.stop>
      <form @submit.prevent="save">
        <header>
          <div class="eyebrow mint">{{ typeName(type) }}</div>
          <h2>{{ label }}</h2>
        </header>
        <div class="tuple-grid" :style="{ '--lanes': dims?.[1] ?? Math.min(4, value.length) }">
          <label v-for="(_, i) in draft" :key="i">
            {{ laneLabel(i) }}
            <input v-if="lane === 'bool'" type="checkbox" :checked="!!draft[i]" @change="editLane(i, $event)" />
            <input
              v-else
              type="number"
              required
              :step="lane === 'scalar' ? 'any' : 1"
              :min="lane === 'int' ? -2147483648 : lane === 'uint' ? 0 : undefined"
              :max="lane === 'int' ? 2147483647 : lane === 'uint' ? 4294967295 : undefined"
              :value="draft[i]"
              @input="editLane(i, $event)"
            />
          </label>
        </div>
        <footer>
          <button type="button" @click="dialog?.close()">取消</button>
          <button class="primary" type="submit" :disabled="!valid">应用</button>
        </footer>
      </form>
    </dialog>
  </Teleport>
</template>

<style scoped>
.tuple-open {
  width: 100%;
  max-width: 140px;
  min-width: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  padding: 2px 5px;
  border: 1px solid #48534d;
  border-radius: 4px;
  background: #222a25;
  color: #d5e1d8;
  text-align: center;
  font: 11px var(--mono, monospace);
  cursor: pointer;
}
.tuple-open:disabled {
  color: #9ca99e;
  cursor: default;
}
.tuple-dialog {
  padding: 18px;
  width: min(400px, calc(100vw - 24px));
  background: #202623;
  color: #e0e9e3;
  border: 1px solid #47574d;
  border-radius: 8px;
  box-shadow: 0 16px 50px #0008;
}
.tuple-dialog::backdrop {
  background: #080d0bbd;
}
.tuple-dialog h2 {
  font-size: 18px;
  margin: 6px 0 14px;
}
.tuple-grid {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(var(--lanes), minmax(0, 1fr));
}
.tuple-grid label {
  display: grid;
  gap: 5px;
  font: 11px var(--mono, monospace);
  color: #adbbaf;
}
.tuple-grid input {
  width: 100%;
  padding: 6px 3px;
  border-radius: 3px;
  border: 1px solid #48554d;
  background: #171e19;
  color: #e4ede6;
}
.tuple-grid input[type='checkbox'] {
  width: 16px;
  height: 16px;
  accent-color: #8ed9b4;
}
.tuple-dialog footer {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 18px;
}
.tuple-dialog footer button {
  padding: 6px 12px;
  border: 1px solid #46534a;
  border-radius: 4px;
}
.tuple-dialog .primary:disabled {
  opacity: 0.45;
}
</style>
