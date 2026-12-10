<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { mathGroups, mathItems, matchesMath, type MathItem } from '../editor/mathLibrary'
import { definitionOf, overloadSignatures, signatureOf, type Kind } from '../graph'
import { portTypes } from '../editor/portTypes'
import Icon from './Icon.vue'

const emit = defineEmits<{ add: [kind: Kind, signature?: string] }>()
const dialog = ref<HTMLDialogElement>(),
  search = ref<HTMLInputElement>(),
  list = ref<HTMLElement>()
const queryText = ref('')
const group = ref('')
const family = ref('')
const choice = ref<string>()
// 同名签名合并为一项。先按具体签名过滤，确保类型搜索也能选中对应重载。
const families = computed(() => {
  const map = new Map<string, MathItem[]>()
  for (const item of mathItems) {
    if ((group.value && item.group !== group.value) || !matchesMath(item, queryText.value)) continue
    const key = item.name
    const variants = map.get(key) ?? []
    variants.push(item)
    map.set(key, variants)
  }
  const common = ['+', '-', '*', '/', '%', 'abs', 'clamp', 'mix', 'smoothstep', 'dot', 'normalize']
  const term = queryText.value.trim().toLowerCase()
  function rank(key: string): number {
    if (key.toLowerCase() === term) return -1
    const index = common.indexOf(key)
    return index < 0 ? common.length : index
  }
  return [...map].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
})
const variants = computed(() => families.value.find(([k]) => k === family.value)?.[1] ?? [])
const selected = computed(() => variants.value.find(v => v.key === choice.value))
const selectedSig = computed(() =>
  selected.value ? signatureOf(selected.value.kind, selected.value.signatureId) : undefined,
)
watch(
  families,
  rows => {
    if (!rows.some(([key]) => key === family.value)) family.value = rows[0]?.[0] ?? ''
    if (list.value) list.value.scrollTop = 0
  },
  { immediate: true },
)
watch(
  variants,
  rows => {
    if (!rows.some(x => x.key === choice.value)) choice.value = rows[0]?.key
  },
  { immediate: true },
)
// 等搜索条件触发的列表更新完成，再应用调用方指定的运算。
async function open(query = '', preferred = '', category = ''): Promise<void> {
  queryText.value = query
  group.value = category
  dialog.value?.showModal()
  await nextTick()
  family.value = preferred || families.value[0]?.[0] || ''
  search.value?.focus()
  search.value?.select()
}
function add(): void {
  if (!selected.value) return
  emit('add', selected.value.kind, selected.value.signatureId)
  dialog.value?.close()
}
defineExpose({ open })
</script>
<template>
  <dialog
    ref="dialog"
    class="math-dialog"
    aria-label="WGSL 运算库"
    @click="$event.target === dialog && dialog?.close()"
    @keydown.stop
  >
    <header>
      <div>
        <div class="eyebrow mint">SHADER MATH</div>
        <h2>WGSL 运算库</h2>
      </div>
      <button class="icon-button" aria-label="关闭运算库" @click="dialog?.close()"><Icon name="close" /></button>
    </header>
    <div class="math-filters">
      <label class="math-search">
        <Icon name="search" :size="15" />
        <input ref="search" v-model="queryText" placeholder="搜索函数、运算符或类型…" aria-label="搜索 WGSL 运算" />
      </label>
      <select v-model="group" aria-label="运算分类">
        <option value="">全部分类</option>
        <option v-for="g in mathGroups" :key="g">{{ g }}</option>
      </select>
    </div>
    <div class="math-split">
      <div ref="list" class="math-operations" role="group" aria-label="运算列表">
        <button
          v-for="[key, items] in families"
          :key="key"
          :data-family="key"
          :class="{ chosen: family === key }"
          :aria-pressed="family === key"
          @click="family = key"
        >
          <span>
            {{ key }}
            <em>{{ items[0]?.label.split(' · ')[0] }}</em>
          </span>
          <small>{{ items.length > 1 ? items.length : '›' }}</small>
        </button>
        <p v-if="!families.length">没有匹配的运算。</p>
      </div>
      <div v-if="selected" class="math-detail">
        <span class="eyebrow">{{ selected.group }}</span>
        <h3>{{ selected.name }}</h3>
        <strong>{{ selected.label }}</strong>
        <p v-if="definitionOf(selected.kind).description">{{ definitionOf(selected.kind).description }}</p>
        <label class="math-overload">
          参数签名
          <select v-model="choice" aria-label="参数签名">
            <option v-for="v in variants" :key="v.key" :value="v.key">{{ v.signature }}</option>
          </select>
        </label>
        <p v-if="overloadSignatures(selected.kind, selected.signatureId).length > 1">
          所选签名用作默认值。连线后，节点会自动推断输入和输出类型。
        </p>
        <div v-if="selectedSig" class="io-list">
          <div v-for="s in selectedSig.inputs" :key="s.key">
            <i :style="{ background: portTypes[s.type].color }" />
            <span>{{ s.label }}</span>
            <code>{{ portTypes[s.type].shader }}</code>
          </div>
          <div
            v-for="(port, index) in selectedSig.outputs"
            :key="port.key ?? 'out'"
            :class="{ 'io-result': index === 0 }"
          >
            <i :style="{ background: portTypes[port.type].color }" />
            <span>{{ port.key ? '输出 ' + port.label : '输出' }}</span>
            <code>{{ portTypes[port.type].shader }}</code>
          </div>
        </div>
      </div>
    </div>
    <footer>
      <small>{{ families.length }} 个匹配项</small>
      <button class="primary" :disabled="!selected" @click="add">
        <Icon name="plus" :size="14" />
        添加节点
      </button>
    </footer>
  </dialog>
</template>

<style scoped>
.math-dialog {
  width: min(650px, calc(100vw - 24px));
  max-height: 90dvh;
  overflow: auto;
  padding: 0;
  background: #202523;
  color: #e3eae4;
  border: 1px solid #435046;
  border-radius: 10px;
  box-shadow: 0 20px 80px #0008;
}
.math-dialog::backdrop {
  background: #080c0bcc;
}
.math-dialog > header,
.math-dialog footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 17px 20px;
}
.math-dialog h2 {
  margin-top: 5px;
  font-size: 20px;
}
.math-filters {
  display: flex;
  gap: 8px;
  padding: 0 20px 14px;
}
.math-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 9px;
  flex: 1;
  min-width: 0;
  background: #151a17;
  border: 1px solid #444d46;
  border-radius: 5px;
  color: #b8c6ba;
}
.math-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: none;
  outline: 0;
  padding: 8px 0;
  color: inherit;
  font-size: 12px;
}
.math-search:focus-within {
  outline: 1px solid var(--mint);
}
select {
  font-size: 12px;
  color: #d2ddd5;
  padding: 5px;
  border: 1px solid #455047;
  border-radius: 4px;
  background: #242c26;
  max-width: 100%;
}
.math-split {
  display: grid;
  grid-template-columns: minmax(125px, 0.8fr) minmax(0, 1.2fr);
  height: clamp(210px, 44dvh, 370px);
  border-block: 1px solid #354039;
}
.math-operations,
.math-detail {
  min-width: 0;
  overflow: auto;
}
.math-operations {
  padding: 6px;
  background: #1a1f1c;
  border-right: 1px solid #354039;
}
.math-operations button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  width: 100%;
  text-align: left;
  padding: 7px 9px;
  border-radius: 4px;
  font: 12px var(--mono);
  overflow-wrap: anywhere;
}
.math-operations button > span {
  display: grid;
  gap: 3px;
}
.math-operations em {
  font:
    10px/1.25 system-ui,
    sans-serif;
  color: #a7b6a9;
}
.math-operations small,
.math-dialog footer small {
  font: 10px var(--mono);
  color: #a4b5a8;
}
.math-operations button:hover,
.math-operations .chosen {
  background: #304036;
  color: #c3efce;
}
.math-operations p,
.math-detail p {
  color: #afbab1;
  font-size: 12px;
  padding: 8px 0;
  line-height: 1.6;
}
.math-detail {
  padding: 18px;
}
.math-detail h3 {
  margin: 6px 0 5px;
  font: 600 19px var(--mono);
  overflow-wrap: anywhere;
}
.math-detail strong {
  font-size: 12px;
  color: #c3d1c6;
}
.math-overload {
  display: grid;
  gap: 5px;
  font-size: 11px;
  color: #a8b6aa;
  margin: 16px 0;
}
.math-overload select {
  width: 100%;
  font: 11px var(--mono);
}
.io-list > div {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  padding: 5px 1px;
  color: #c8d2c9;
}
.io-list i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.io-list code {
  margin-left: auto;
  font: 10px var(--mono);
  color: #a6b9aa;
}
.io-result {
  border-top: 1px solid #3c463e;
  margin-top: 5px;
}
.math-dialog footer button {
  display: flex;
  gap: 5px;
  align-items: center;
  padding: 7px 13px;
  font-size: 12px;
}
.math-dialog footer {
  padding: 12px 20px;
}
@media (max-width: 460px) {
  .math-detail {
    padding: 12px 10px;
  }
  .math-split {
    grid-template-columns: minmax(100px, 0.75fr) minmax(0, 1.25fr);
  }
  .math-filters {
    padding-inline: 12px;
  }
  .math-filters > select {
    max-width: 103px;
  }
}
</style>
