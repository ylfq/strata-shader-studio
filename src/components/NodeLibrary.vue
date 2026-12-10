<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { definitionOf, nodeEn, nodeKinds, nodeLabel, type Kind } from '../graph'
import { endNodeDrag, startNodeDrag } from '../editor/dragNode'
import { componentGroup, mathItems, matchesMath, type MathItem } from '../editor/mathLibrary'
import Icon from './Icon.vue'
import MathLibrary from './MathLibrary.vue'

defineEmits<{ add: [kind: Kind, signature?: string]; help: [] }>()
const searchBox = ref<HTMLInputElement>()
const mathLibrary = ref<InstanceType<typeof MathLibrary>>()
const query = ref('')
const collapsed = ref<string[]>([])

interface LibraryEntry {
  key: string
  kind: Kind
  signature?: string
}

interface LibraryGroup {
  name: string
  en: string
  items: LibraryEntry[]
}

const entry = (kind: Kind, signature?: string): LibraryEntry => ({
  key: signature ? `${kind}:${signature}` : kind,
  kind,
  ...(signature ? { signature } : {}),
})

const libraryGroups: LibraryGroup[] = [
  { name: '输入', en: 'INPUT', items: ['uv', 'value', 'time'].map((k) => entry(k)) },
  { name: '变换', en: 'TRANSFORM', items: ['transformMatrix', 'transform'].map((k) => entry(k)) },
  {
    name: componentGroup,
    en: 'COMPONENTS',
    items: [entry('combine'), entry('combineMatrix'), entry('split'), entry('splitMatrix')],
  },
  {
    name: '基础运算',
    en: 'MATH',
    items: ['add', 'subtract', 'product', 'divide', 'min', 'max', 'sin', 'cos', 'abs', 'fract'].map((k) => entry(k)),
  },
  {
    name: '噪声',
    en: 'NOISE',
    items: ['whiteNoise', 'valueNoise', 'perlinNoise', 'simplexNoise', 'voronoiNoise'].map((k) => entry(k)),
  },
  { name: '颜色处理', en: 'COLOR', items: ['ramp', 'mix', 'multiply'].map((k) => entry(k)) },
  { name: '输出', en: 'OUTPUT', items: [entry('output')] },
]

const componentItems = mathItems.filter((item) => item.component)
const familyCount = new Set(mathItems.map((item) => item.name)).size
const term = computed(() => query.value.trim().toLowerCase())

// 快捷结果按运算名去重。完整签名仍可在弹出的运算库中选择。
const matches = computed(() => {
  const byName = new Map<string, MathItem>()
  if (term.value) {
    for (const item of mathItems) {
      if (!item.quickSearch || byName.has(item.name)) continue
      if (matchesMath(item, term.value)) byName.set(item.name, item)
    }
  }
  return [...byName.values()]
})
const quickResults = computed(() => {
  const exact = (item: MathItem) => Number(item.name.toLowerCase() === term.value)
  return [...matches.value].sort((a, b) => exact(b) - exact(a)).slice(0, 4)
})

function searchComponents(q: string): LibraryEntry[] {
  const seenOverloadable = new Set<Kind>()
  const result: LibraryEntry[] = []
  for (const item of componentItems) {
    if (!matchesMath(item, q)) continue
    if (definitionOf(item.kind).overloadable) {
      if (seenOverloadable.has(item.kind)) continue
      seenOverloadable.add(item.kind)
    }
    result.push(entry(item.kind, item.signatureId))
  }
  return result
}

const groups = computed(() =>
  libraryGroups
    .map((group) => {
      const items =
        group.en === 'COMPONENTS' && term.value
          ? searchComponents(term.value)
          : group.items.filter((item) => {
              const label = nodeLabel(item)
              const en = nodeEn(item)
              return [label, en, item.kind, item.signature ?? ''].join(' ').toLowerCase().includes(term.value)
            })
      let count = items.length
      if (group.en === 'MATH') count = query.value ? matches.value.length || items.length : familyCount
      if (group.en === 'COMPONENTS' && !query.value) count = componentItems.length
      return { ...group, items, count }
    })
    .filter((group) => group.count > 0),
)

function toggleGroup(key: string): void {
  collapsed.value = collapsed.value.includes(key)
    ? collapsed.value.filter((k) => k !== key)
    : [...collapsed.value, key]
}

async function focusSearch(): Promise<void> {
  await nextTick()
  searchBox.value?.focus()
  searchBox.value?.select()
}

function clearSearch(): void {
  query.value = ''
  searchBox.value?.blur()
}
defineExpose({ focusSearch })
</script>

<template>
  <aside class="library-panel">
    <div class="panel-heading">
      <div class="eyebrow">NODE LIBRARY</div>
      <div class="heading-line">
        <h2>节点库</h2>
        <span class="count-tag" :title="`共 ${nodeKinds.length} 个节点类型（含 ${mathItems.length} 个运算签名）`">{{
          nodeKinds.length
        }}</span>
      </div>
    </div>
    <label class="search-field">
      <Icon name="search" :size="15" />
      <input
        ref="searchBox"
        v-model="query"
        placeholder="搜索节点…"
        aria-label="搜索节点"
        @keydown.esc="clearSearch"
      />
      <kbd v-if="!query">/</kbd>
      <button v-else title="清空搜索" @click.prevent="query = ''"><Icon name="close" :size="12" /></button>
    </label>
    <div class="node-list">
      <div
        v-for="group in groups"
        :key="group.en"
        class="library-group"
        :class="{ 'math-group': group.en === 'MATH' || group.en === 'COMPONENTS' }"
      >
        <button
          class="group-head"
          :aria-expanded="!!query || !collapsed.includes(group.en)"
          @click="toggleGroup(group.en)"
        >
          <Icon
            class="group-caret"
            :class="{ fold: collapsed.includes(group.en) && !query }"
            name="chevron"
            :size="13"
          />
          <span>{{ group.name }}</span>
          <small>{{ String(group.count).padStart(2, '0') }}</small>
        </button>
        <div v-if="query || !collapsed.includes(group.en)" class="group-items">
          <button
            v-if="group.en === 'COMPONENTS' && !query"
            class="browse-components"
            @click="mathLibrary?.open('', 'Combine', componentGroup)"
          >
            选择组合与拆分类型
            <span aria-hidden="true">›</span>
          </button>
          <button
            v-if="group.en === 'MATH' && (!query || matches.length)"
            class="browse-math"
            @click="mathLibrary?.open(query)"
          >
            <Icon name="math" :size="16" />
            <span>{{ query ? '查看匹配的 WGSL 运算' : 'WGSL 运算库' }}</span>
            <span aria-hidden="true">›</span>
          </button>
          <button
            v-for="result in group.en === 'MATH' ? quickResults : []"
            :key="result.name"
            class="math-result"
            draggable="true"
            :title="'点击选择签名，或拖入画布添加 ' + result.label"
            @dragstart="startNodeDrag($event, result.kind, result.signatureId)"
            @dragend="endNodeDrag"
            @click="mathLibrary?.open(query, result.name)"
          >
            {{ result.name }}
          </button>
          <button
            v-for="item in group.items"
            :key="item.key"
            class="library-item"
            draggable="true"
            :title="'点击或拖入画布添加' + nodeLabel(item)"
            @dragstart="startNodeDrag($event, item.kind, item.signature)"
            @dragend="endNodeDrag"
            @click="$emit('add', item.kind, item.signature)"
          >
            <span :style="{ '--node-color': definitionOf(item.kind).color }" class="kind-icon">
              <Icon :name="definitionOf(item.kind).icon ?? item.kind" :size="15" />
            </span>
            <span>{{ nodeLabel(item) }}</span>
            <Icon class="item-add" name="plus" :size="13" />
          </button>
        </div>
      </div>
      <p v-if="!groups.length" class="empty-text">没有匹配的节点</p>
    </div>
    <button class="help-link" @click="$emit('help')">
      <Icon name="keyboard" :size="17" />
      <span>操作与快捷键</span>
      <kbd>?</kbd>
    </button>
  </aside>
  <MathLibrary ref="mathLibrary" @add="(kind, sig) => $emit('add', kind, sig)" />
</template>
