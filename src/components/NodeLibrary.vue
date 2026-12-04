<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { nodeKinds, definitionOf, type Kind } from '../graph'
import { endNodeDrag, startNodeDrag } from '../editor/dragNode'
import { componentGroup, isComponentKind, mathItems, matchesMath, type MathItem } from '../editor/mathLibrary'
import Icon from './Icon.vue'
import MathLibrary from './MathLibrary.vue'

defineEmits<{ add: [kind: Kind]; help: [] }>()
const searchBox = ref<HTMLInputElement>()
const mathLibrary = ref<InstanceType<typeof MathLibrary>>()
const query = ref('')
const collapsed = ref<string[]>([])
interface LibraryGroup {
  name: string
  en: string
  kinds: Kind[]
}

const libraryGroups: LibraryGroup[] = [
  { name: '输入', en: 'INPUT', kinds: ['uv', 'value', 'time'] },
  {
    name: componentGroup,
    en: 'COMPONENTS',
    kinds: ['wgsl.makevec2', 'split.vec2', 'wgsl.makevec3', 'split.vec3', 'wgsl.makevec4', 'split.vec4'],
  },
  {
    name: '基础运算',
    en: 'MATH',
    kinds: ['add', 'subtract', 'product', 'divide', 'min', 'max', 'sin', 'cos', 'abs', 'fract'],
  },
  {
    name: '纹理生成',
    en: 'GENERATORS',
    kinds: ['marble', 'perlin', 'simplex', 'ridged', 'noise', 'voronoi', 'crackle', 'white', 'wave', 'checker'],
  },
  { name: '颜色处理', en: 'COLOR', kinds: ['ramp', 'mix', 'multiply'] },
  { name: '输出', en: 'OUTPUT', kinds: ['output'] },
]

const componentItems = mathItems.filter((item) => isComponentKind(item.kind))
const familyCount = new Set(mathItems.map((item) => item.name)).size
const term = computed(() => query.value.trim().toLowerCase())

// 快捷结果按运算名去重。完整签名仍可在弹出的运算库中选择。
const matches = computed(() => {
  const byName = new Map<string, MathItem>()
  if (term.value) {
    for (const item of mathItems) {
      if (!item.kind.startsWith('wgsl.') || isComponentKind(item.kind) || byName.has(item.name)) continue
      if (matchesMath(item, term.value)) byName.set(item.name, item)
    }
  }
  return [...byName.values()]
})
const quickResults = computed(() => {
  const exact = (item: MathItem) => Number(item.name.toLowerCase() === term.value)
  return [...matches.value].sort((a, b) => exact(b) - exact(a)).slice(0, 4)
})

const groups = computed(() =>
  libraryGroups
    .map((group) => {
      const kinds =
        group.en === 'COMPONENTS' && term.value
          ? componentItems.filter((item) => matchesMath(item, term.value)).map((item) => item.kind)
          : group.kinds.filter((kind) => {
              const { label, en } = definitionOf(kind)
              return [label, en, kind].join(' ').toLowerCase().includes(term.value)
            })
      let count = kinds.length
      if (group.en === 'MATH') count = query.value ? matches.value.length || kinds.length : familyCount
      if (group.en === 'COMPONENTS' && !query.value) count = componentItems.length
      return { ...group, kinds, count }
    })
    .filter((group) => group.count > 0)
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
        <span class="count-tag" title="含各运算的类型签名">{{ nodeKinds.length }}</span>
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
            @click="mathLibrary?.open('', 'Split', componentGroup)"
          >
            选择向量类型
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
            @dragstart="startNodeDrag($event, result.kind)"
            @dragend="endNodeDrag"
            @click="mathLibrary?.open(query, result.name)"
          >
            {{ result.name }}
          </button>
          <button
            v-for="kind in group.kinds"
            :key="kind"
            class="library-item"
            draggable="true"
            :title="'点击或拖入画布添加' + definitionOf(kind).label"
            @dragstart="startNodeDrag($event, kind)"
            @dragend="endNodeDrag"
            @click="$emit('add', kind)"
          >
            <span :style="{ '--node-color': definitionOf(kind).color }" class="kind-icon">
              <Icon :name="kind" :size="15" />
            </span>
            <span>{{ definitionOf(kind).label }}</span>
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
  <MathLibrary ref="mathLibrary" @add="$emit('add', $event)" />
</template>
