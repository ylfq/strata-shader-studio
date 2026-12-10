<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComponentPublicInstance,
} from 'vue'
import { gpuServiceKey, ShowcaseRenderer, type PreviewMode } from '../gpu'
import {
  showcaseCases,
  showcaseCategories,
  showcaseGraph,
  type ShowcaseCase,
  type ShowcaseCategoryId,
  type ShowcaseId,
} from '../editor/showcase'
import Icon from './Icon.vue'

const props = defineProps<{
  activePreset: ShowcaseId
}>()

const emit = defineEmits<{
  open: [id: ShowcaseId]
}>()

const gpu = inject(gpuServiceKey)
if (!gpu) throw new Error('缺少 GPUService 上下文')

const renderer = new ShowcaseRenderer(gpu.ctx)
const category = ref<ShowcaseCategoryId>('all')
const galleryMode = ref<PreviewMode>('plane')

// 预计算每个案例的节点与连线统计，避免渲染期间重复构图。
const graphStats = new Map<ShowcaseId, { nodes: number; edges: number }>(
  showcaseCases.map((item) => {
    const graph = showcaseGraph(item.id)
    return [item.id, { nodes: graph.nodes.length, edges: graph.edges.length }]
  }),
)

const dynamicCount = showcaseCases.filter((item) => item.animated).length

const filteredCases = computed(() => {
  if (category.value === 'all') return showcaseCases
  if (category.value === 'dynamic') return showcaseCases.filter((item) => item.animated)
  return showcaseCases.filter((item) => item.category === category.value)
})

function categoryCount(id: ShowcaseCategoryId): number {
  if (id === 'all') return showcaseCases.length
  if (id === 'dynamic') return dynamicCount
  return showcaseCases.filter((item) => item.category === id).length
}

function statsOf(id: ShowcaseId) {
  return graphStats.get(id) ?? { nodes: 0, edges: 0 }
}

// ── 网格卡片表面管理（视口裁剪 + 自适应分辨率） ───────────────────────────────

const cardContainers = new Map<ShowcaseId, HTMLElement>()
const cardCanvases = new Map<ShowcaseId, HTMLCanvasElement>()
const visibleCards = new Set<ShowcaseId>()
let intersectionObserver: IntersectionObserver | undefined
let resizeObserver: ResizeObserver | undefined

function cardSurfaceKey(id: ShowcaseId): string {
  return 'card:' + id
}

function measureCard(id: ShowcaseId): { width: number; height: number } {
  const el = cardContainers.get(id)
  if (!el || el.clientWidth <= 0 || el.clientHeight <= 0) return { width: 320, height: 240 }
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
  const width = Math.max(160, Math.min(540, Math.round(el.clientWidth * dpr)))
  const height = Math.max(120, Math.min(405, Math.round(el.clientHeight * dpr)))
  return { width, height }
}

function syncCardSurface(id: ShowcaseId): void {
  const canvas = cardCanvases.get(id)
  if (!canvas) return
  const { width, height } = measureCard(id)
  renderer.attach(cardSurfaceKey(id), id, canvas, {
    width,
    height,
    mode: galleryMode.value,
    autoSpin: galleryMode.value === 'sphere',
    visible: visibleCards.has(id),
    priority: 1,
  })
}

function bindCardStage(id: ShowcaseId, el: Element | ComponentPublicInstance | null): void {
  const prev = cardContainers.get(id)
  if (prev && prev !== el) {
    intersectionObserver?.unobserve(prev)
    resizeObserver?.unobserve(prev)
    cardContainers.delete(id)
    visibleCards.delete(id)
  }
  if (el instanceof HTMLElement) {
    el.dataset.showcaseId = id
    cardContainers.set(id, el)
    intersectionObserver?.observe(el)
    resizeObserver?.observe(el)
    // 首屏同步判断是否在可视区域内，避免等待首轮观察回调。
    const rect = el.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0 && rect.bottom >= -120 && rect.top <= window.innerHeight + 120) {
      visibleCards.add(id)
    }
    syncCardSurface(id)
  }
}

function bindCardCanvas(id: ShowcaseId, el: Element | ComponentPublicInstance | null): void {
  const prev = cardCanvases.get(id)
  if (el instanceof HTMLCanvasElement) {
    if (prev === el) return
    cardCanvases.set(id, el)
    syncCardSurface(id)
  } else if (prev) {
    cardCanvases.delete(id)
    renderer.detach(cardSurfaceKey(id), prev)
  }
}

watch(galleryMode, (mode) => {
  for (const id of cardCanvases.keys()) {
    renderer.update(cardSurfaceKey(id), {
      mode,
      autoSpin: mode === 'sphere',
    })
  }
})

// ── 沉浸预览弹窗管理 ──────────────────────────────────────────────────────────

const inspectId = ref<ShowcaseId | null>(null)
const inspectMode = ref<PreviewMode>('plane')
const modalStage = ref<HTMLDivElement>()
const modalCanvas = ref<HTMLCanvasElement>()
let modalResizeObserver: ResizeObserver | undefined
let modalYaw = 0
let dragState: { x: number; yaw: number; pointerId: number } | null = null

const inspectCase = computed<ShowcaseCase | null>(() =>
  inspectId.value ? (showcaseCases.find((item) => item.id === inspectId.value) ?? null) : null,
)

const inspectIndex = computed(() =>
  inspectId.value ? filteredCases.value.findIndex((item) => item.id === inspectId.value) : -1,
)

function measureModal(): { width: number; height: number } {
  const el = modalStage.value
  if (!el || el.clientWidth <= 0 || el.clientHeight <= 0) return { width: 640, height: 640 }
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(240, Math.min(960, Math.round(el.clientWidth * dpr)))
  const height = Math.max(240, Math.min(960, Math.round(el.clientHeight * dpr)))
  return { width, height }
}

function syncModalSurface(): void {
  if (!inspectId.value || !modalCanvas.value) return
  const { width, height } = measureModal()
  renderer.attach('modal', inspectId.value, modalCanvas.value, {
    width,
    height,
    mode: inspectMode.value,
    yaw: modalYaw,
    autoSpin: inspectMode.value === 'sphere' && !dragState,
    visible: true,
    priority: 0,
  })
}

async function openInspect(id: ShowcaseId): Promise<void> {
  inspectId.value = id
  inspectMode.value = galleryMode.value
  modalYaw = 0
  renderer.setModalActive(true)
  await nextTick()
  if (modalStage.value) {
    modalResizeObserver?.disconnect()
    modalResizeObserver = new ResizeObserver(syncModalSurface)
    modalResizeObserver.observe(modalStage.value)
  }
  syncModalSurface()
}

function closeInspect(): void {
  if (!inspectId.value) return
  modalResizeObserver?.disconnect()
  modalResizeObserver = undefined
  dragState = null
  renderer.detach('modal', modalCanvas.value)
  inspectId.value = null
  renderer.setModalActive(false)
}

function stepInspect(delta: -1 | 1): void {
  const list = filteredCases.value
  if (!list.length || !inspectId.value) return
  const currentIdx = list.findIndex((item) => item.id === inspectId.value)
  const nextIdx = ((currentIdx < 0 ? 0 : currentIdx) + delta + list.length) % list.length
  inspectId.value = list[nextIdx]!.id
  modalYaw = 0
  syncModalSurface()
}

function startSphereDrag(event: PointerEvent): void {
  if (inspectMode.value !== 'sphere' || event.button !== 0 || !modalStage.value) return
  dragState = { x: event.clientX, yaw: modalYaw, pointerId: event.pointerId }
  modalStage.value.setPointerCapture(event.pointerId)
  renderer.update('modal', { autoSpin: false })
}

function moveSphereDrag(event: PointerEvent): void {
  if (!dragState || dragState.pointerId !== event.pointerId || !modalStage.value) return
  modalYaw = dragState.yaw + ((event.clientX - dragState.x) * Math.PI * 2) / Math.max(1, modalStage.value.clientWidth)
  renderer.update('modal', { yaw: modalYaw, autoSpin: false })
}

function endSphereDrag(): void {
  if (!dragState) return
  dragState = null
  renderer.update('modal', { autoSpin: inspectMode.value === 'sphere' })
}

watch(inspectMode, () => {
  dragState = null
  syncModalSurface()
})

function onKeydown(event: KeyboardEvent): void {
  if (!inspectId.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeInspect()
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    if (inspectMode.value === 'sphere') {
      modalYaw -= 0.2
      renderer.update('modal', { yaw: modalYaw, autoSpin: false })
    } else {
      stepInspect(-1)
    }
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    if (inspectMode.value === 'sphere') {
      modalYaw += 0.2
      renderer.update('modal', { yaw: modalYaw, autoSpin: false })
    } else {
      stepInspect(1)
    }
  } else if (event.key === ' ') {
    event.preventDefault()
    renderer.setPlaying(!renderer.playing.value)
  }
}

function openInStudio(id: ShowcaseId): void {
  closeInspect()
  emit('open', id)
}

onMounted(() => {
  intersectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.showcaseId as ShowcaseId | undefined
        if (!id) continue
        if (entry.isIntersecting) visibleCards.add(id)
        else visibleCards.delete(id)
        renderer.update(cardSurfaceKey(id), { visible: entry.isIntersecting })
      }
    },
    { rootMargin: '140px 0px' },
  )

  resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const id = (entry.target as HTMLElement).dataset.showcaseId as ShowcaseId | undefined
      if (!id) continue
      const { width, height } = measureCard(id)
      renderer.update(cardSurfaceKey(id), { width, height })
    }
  })

  for (const [id, el] of cardContainers) {
    intersectionObserver.observe(el)
    resizeObserver.observe(el)
    syncCardSurface(id)
  }

  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  intersectionObserver?.disconnect()
  resizeObserver?.disconnect()
  modalResizeObserver?.disconnect()
  renderer.dispose()
})
</script>

<template>
  <section class="showcase-page" aria-label="动态着色器案例库">
    <div class="showcase-shell">
      <header class="showcase-hero">
        <div class="hero-copy">
          <div class="eyebrow mint">
            <span class="eyebrow-line" />
            SHADER SHOWCASE
          </div>
          <div class="hero-title-row">
            <h1>着色器案例库</h1>
            <span class="hero-metric">
              {{ showcaseCases.length }} 案例
              <i>·</i>
              {{ dynamicCount }} 实时动态
            </span>
          </div>
          <p class="hero-subtitle">
            全部案例均由 Strata 原生程序化节点实时编译为 WebGPU 着色器，可独立沉浸检视，或一键载入设计台自由拆解与再创作。
          </p>
        </div>
        <div class="hero-controls">
          <div class="segmented" aria-label="案例预览几何体">
            <button
              type="button"
              :class="{ active: galleryMode === 'plane' }"
              :aria-pressed="galleryMode === 'plane'"
              @click="galleryMode = 'plane'"
            >
              <Icon name="plane" :size="13" />
              平面
            </button>
            <button
              type="button"
              :class="{ active: galleryMode === 'sphere' }"
              :aria-pressed="galleryMode === 'sphere'"
              @click="galleryMode = 'sphere'"
            >
              <Icon name="sphere" :size="14" />
              3D 球体
            </button>
          </div>
          <button
            type="button"
            class="motion-toggle"
            :class="{ paused: !renderer.playing.value }"
            :aria-pressed="renderer.playing.value"
            @click="renderer.setPlaying(!renderer.playing.value)"
          >
            <Icon :name="renderer.playing.value ? 'pause' : 'play'" :size="13" />
            <span>{{ renderer.playing.value ? '暂停动态' : '播放动态' }}</span>
          </button>
        </div>
      </header>

      <nav class="filter-bar" aria-label="案例分类筛选">
        <button
          v-for="tab in showcaseCategories"
          :key="tab.id"
          type="button"
          class="filter-pill"
          :class="{ active: category === tab.id }"
          :aria-pressed="category === tab.id"
          @click="category = tab.id"
        >
          <Icon v-if="tab.id === 'dynamic'" name="sparkles" :size="13" />
          <span>{{ tab.label }}</span>
          <small>{{ String(categoryCount(tab.id)).padStart(2, '0') }}</small>
        </button>
      </nav>

      <div class="showcase-grid">
        <article
          v-for="item in filteredCases"
          :key="item.id"
          class="showcase-card"
          :class="{ active: item.id === activePreset }"
          :style="{ '--card-tint': item.tint }"
        >
          <div
            :ref="(el) => bindCardStage(item.id, el)"
            class="card-stage"
            role="button"
            tabindex="0"
            :aria-label="'沉浸预览 ' + item.title"
            @click="openInspect(item.id)"
            @keydown.enter.prevent="openInspect(item.id)"
            @keydown.space.prevent="openInspect(item.id)"
          >
            <canvas
              :ref="(el) => bindCardCanvas(item.id, el)"
              class="card-canvas"
              :class="{ ready: renderer.readyIds.value.has(item.id) }"
            />
            <div v-if="!renderer.readyIds.value.has(item.id)" class="card-skeleton" aria-hidden="true">
              <span>{{ renderer.failedIds.value.has(item.id) ? 'SHADER ERROR' : 'COMPILING WGSL…' }}</span>
            </div>
            <div class="frame-mark tl" />
            <div class="frame-mark tr" />
            <div class="frame-mark bl" />
            <div class="frame-mark br" />

            <div class="stage-top">
              <span class="code-badge">{{ item.code }}</span>
              <span v-if="item.animated" class="live-badge">
                <i class="live-pulse" :class="{ paused: !renderer.playing.value }" />
                动态 LIVE
              </span>
              <span v-else class="static-badge">静态材质</span>
              <span v-if="item.id === activePreset" class="editing-badge">
                <Icon name="check" :size="10" :stroke="2.5" />
                当前编辑
              </span>
            </div>

            <button
              type="button"
              class="stage-expand"
              title="沉浸预览"
              aria-label="沉浸预览"
              @click.stop="openInspect(item.id)"
            >
              <Icon name="expand" :size="13" />
            </button>
          </div>

          <div class="card-body">
            <div class="card-head">
              <div class="card-titles">
                <h2>{{ item.title }}</h2>
                <small>{{ item.en }}</small>
              </div>
              <span class="node-count-pill" :title="`${statsOf(item.id).nodes} 个节点 · ${statsOf(item.id).edges} 条连线`">
                {{ statsOf(item.id).nodes }} 节点
              </span>
            </div>

            <p class="card-desc">{{ item.description }}</p>

            <ul class="tag-list" aria-label="技术标签">
              <li v-for="tag in item.tags" :key="tag">{{ tag }}</li>
            </ul>

            <div class="card-actions">
              <button type="button" class="card-btn ghost" @click="openInspect(item.id)">
                <Icon name="eye" :size="14" />
                沉浸预览
              </button>
              <button type="button" class="card-btn primary-action" @click="openInStudio(item.id)">
                <Icon name="nodes" :size="14" />
                在设计台打开
                <Icon name="arrow-up-right" :size="13" />
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>

    <div
      v-if="inspectCase"
      class="inspect-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="inspectCase.title + ' 实时预览'"
      @click.self="closeInspect"
    >
      <div class="inspect-modal" :style="{ '--card-tint': inspectCase.tint }">
        <div
          ref="modalStage"
          class="inspect-stage"
          :class="{ globe: inspectMode === 'sphere' }"
          @pointerdown="startSphereDrag"
          @pointermove="moveSphereDrag"
          @pointerup="endSphereDrag"
          @pointercancel="endSphereDrag"
          @lostpointercapture="endSphereDrag"
        >
          <canvas
            ref="modalCanvas"
            class="inspect-canvas"
            :class="{ ready: renderer.readyIds.value.has(inspectCase.id) }"
          />
          <div class="frame-mark tl" />
          <div class="frame-mark tr" />
          <div class="frame-mark bl" />
          <div class="frame-mark br" />

          <div class="inspect-stage-hud">
            <div class="segmented" aria-label="预览模式">
              <button
                type="button"
                :class="{ active: inspectMode === 'plane' }"
                :aria-pressed="inspectMode === 'plane'"
                @click="inspectMode = 'plane'"
              >
                <Icon name="plane" :size="13" />
                平面
              </button>
              <button
                type="button"
                :class="{ active: inspectMode === 'sphere' }"
                :aria-pressed="inspectMode === 'sphere'"
                @click="inspectMode = 'sphere'"
              >
                <Icon name="sphere" :size="14" />
                球体
              </button>
            </div>

            <div v-if="inspectCase.animated || inspectMode === 'sphere'" class="hud-transport">
              <button
                type="button"
                class="hud-btn"
                :title="renderer.playing.value ? '暂停 (Space)' : '播放 (Space)'"
                :aria-label="renderer.playing.value ? '暂停' : '播放'"
                @click="renderer.setPlaying(!renderer.playing.value)"
              >
                <Icon :name="renderer.playing.value ? 'pause' : 'play'" :size="13" />
              </button>
              <span class="hud-time">{{ renderer.seconds.value.toFixed(2) }} s</span>
              <button
                type="button"
                class="hud-btn"
                title="时间归零"
                aria-label="时间归零"
                @click="renderer.setTime(0)"
              >
                <Icon name="rewind" :size="13" />
              </button>
            </div>

            <span v-if="inspectMode === 'sphere'" class="sphere-hint">拖动旋转球体</span>
          </div>
        </div>

        <aside class="inspect-info">
          <header class="inspect-header">
            <div class="inspect-eyebrow-row">
              <span class="code-badge">{{ inspectCase.code }}</span>
              <span v-if="inspectCase.animated" class="live-badge">
                <i class="live-pulse" :class="{ paused: !renderer.playing.value }" />
                REALTIME WEBGPU
              </span>
              <span v-else class="static-badge">PROCEDURAL</span>
            </div>
            <button type="button" class="icon-button" aria-label="关闭预览" @click="closeInspect">
              <Icon name="close" :size="17" />
            </button>
          </header>

          <div class="inspect-titles">
            <h2>{{ inspectCase.title }}</h2>
            <p class="inspect-en">{{ inspectCase.en }}</p>
          </div>

          <p class="inspect-desc">{{ inspectCase.description }}</p>

          <dl class="inspect-specs">
            <div>
              <dt>节点规模</dt>
              <dd>{{ statsOf(inspectCase.id).nodes }} 节点 · {{ statsOf(inspectCase.id).edges }} 连线</dd>
            </div>
            <div>
              <dt>驱动模式</dt>
              <dd>{{ inspectCase.animated ? '时间轴实时演化' : '静态程序化材质' }}</dd>
            </div>
            <div>
              <dt>渲染管线</dt>
              <dd>Three.js TSL / WGSL</dd>
            </div>
          </dl>

          <ul class="tag-list inspect-tags">
            <li v-for="tag in inspectCase.tags" :key="tag">{{ tag }}</li>
          </ul>

          <div class="inspect-footer">
            <div class="inspect-nav">
              <button
                type="button"
                class="nav-step-btn"
                :disabled="filteredCases.length <= 1"
                @click="stepInspect(-1)"
              >
                <Icon name="left" :size="14" />
                上一个
              </button>
              <span class="nav-counter">
                {{ inspectIndex + 1 }} / {{ filteredCases.length }}
              </span>
              <button
                type="button"
                class="nav-step-btn"
                :disabled="filteredCases.length <= 1"
                @click="stepInspect(1)"
              >
                下一个
                <Icon name="right" :size="14" />
              </button>
            </div>

            <button type="button" class="primary inspect-open-btn" @click="openInStudio(inspectCase.id)">
              <Icon name="nodes" :size="15" />
              载入到设计台编辑
              <Icon name="arrow-up-right" :size="15" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
.showcase-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background:
    radial-gradient(circle at 12% -8%, #213a3140, transparent 42%),
    radial-gradient(circle at 88% 6%, #2824423b, transparent 40%),
    var(--canvas);
}

.showcase-shell {
  width: min(1440px, 100%);
  margin: 0 auto;
  padding: 28px 30px 44px;
}

.showcase-hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  padding-bottom: 22px;
  border-bottom: 1px solid #2a3031;
}

.hero-copy {
  max-width: 720px;
}

.hero-copy .eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.hero-title-row {
  display: flex;
  align-items: baseline;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.hero-title-row h1 {
  font-size: 26px;
  line-height: 1.2;
  letter-spacing: 0.3px;
  font-weight: 680;
  color: #eff3f0;
}

.hero-metric {
  font: 11px var(--mono);
  color: #9bb8a8;
  background: #1e2a24;
  border: 1px solid #32493d;
  padding: 3px 9px;
  border-radius: 999px;
}

.hero-metric i {
  font-style: normal;
  margin: 0 5px;
  color: #5b7567;
}

.hero-subtitle {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.65;
  color: #9ba59f;
}

.hero-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.motion-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 12px;
  border-radius: 5px;
  border: 1px solid #394d42;
  background: #1d2b23;
  color: #c5ebd4;
  font-size: 11.5px;
  font-weight: 550;
}

.motion-toggle:hover {
  background: #263a2f;
  border-color: #4f6d5c;
}

.motion-toggle.paused {
  border-color: #3a4042;
  background: #202426;
  color: #b1bab5;
}

.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 18px 0 22px;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid #2e3535;
  background: #1a1e20;
  color: #a5b0aa;
  font-size: 12px;
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    color 0.16s ease;
}

.filter-pill small {
  font: 10px var(--mono);
  color: #79857e;
}

.filter-pill:hover {
  border-color: #45514b;
  color: #e4ece6;
}

.filter-pill.active {
  border-color: #6ab994;
  background: #20332a;
  color: #ddf8e8;
}

.filter-pill.active small {
  color: var(--mint);
}

.showcase-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(308px, 1fr));
  gap: 20px;
}

.showcase-card {
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  overflow: hidden;
  background: #1a1e20;
  border: 1px solid #2d3335;
  box-shadow: 0 10px 26px #0000003d;
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.showcase-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--card-tint) 58%, #3c4545);
  box-shadow:
    0 14px 34px #00000059,
    0 0 0 1px color-mix(in srgb, var(--card-tint) 22%, transparent);
}

.showcase-card.active {
  border-color: #82cfa7;
  box-shadow:
    0 12px 28px #0000004d,
    0 0 0 1px #a5ebc330;
}

.card-stage {
  position: relative;
  isolation: isolate;
  aspect-ratio: 4 / 3;
  background:
    radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--card-tint) 24%, #111517), #101315 76%);
  overflow: hidden;
  cursor: pointer;
  outline: none;
}

.card-stage:focus-visible {
  box-shadow: inset 0 0 0 2px var(--mint);
}

.card-canvas {
  display: block;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 0.28s ease;
}

.card-canvas.ready {
  opacity: 1;
}

.card-skeleton {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  background: linear-gradient(
    115deg,
    transparent 20%,
    color-mix(in srgb, var(--card-tint) 16%, transparent) 50%,
    transparent 80%
  );
  background-size: 220% 100%;
  animation: skeleton-sweep 1.5s linear infinite;
}

.card-skeleton span {
  font: 9.5px var(--mono);
  letter-spacing: 1.5px;
  color: #dce5e0a6;
  padding: 4px 8px;
  border-radius: 4px;
  background: #10131499;
}

@keyframes skeleton-sweep {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -120% 0;
  }
}

.stage-top {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 44px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  pointer-events: none;
  z-index: 2;
}

.code-badge,
.live-badge,
.static-badge,
.editing-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font: 9.5px var(--mono);
  letter-spacing: 0.7px;
  backdrop-filter: blur(6px);
}

.code-badge {
  background: #0e1213bd;
  border: 1px solid #ffffff1c;
  color: #e9f0ec;
}

.live-badge {
  background: #13281ed1;
  border: 1px solid #59a87f6e;
  color: #b7f5d2;
}

.live-pulse {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #7df5b6;
  box-shadow: 0 0 8px #7df5b6;
  animation: live-blink 1.6s ease-in-out infinite;
}

.live-pulse.paused {
  animation: none;
  opacity: 0.45;
  box-shadow: none;
}

@keyframes live-blink {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.8);
  }
}

.static-badge {
  background: #141819c7;
  border: 1px solid #ffffff17;
  color: #b6c0ba;
}

.editing-badge {
  background: var(--mint);
  color: #11291d;
  font-weight: 700;
}

.stage-expand {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 2;
  width: 26px;
  height: 26px;
  border-radius: 5px;
  display: grid;
  place-items: center;
  background: #101415bd;
  border: 1px solid #ffffff26;
  color: #ecf3ef;
  backdrop-filter: blur(6px);
  opacity: 0.85;
  transition:
    opacity 0.15s ease,
    background-color 0.15s ease;
}

.card-stage:hover .stage-expand,
.stage-expand:focus-visible {
  opacity: 1;
  background: #1b2421e6;
}

.card-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 15px 16px 16px;
  gap: 10px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.card-titles h2 {
  font-size: 16px;
  line-height: 1.25;
  font-weight: 660;
  color: #eef2ef;
}

.card-titles small {
  display: block;
  margin-top: 2px;
  font: 10.5px var(--mono);
  color: #8b9690;
}

.node-count-pill {
  flex: none;
  font: 10px var(--mono);
  color: #a6b2ab;
  background: #23282a;
  border: 1px solid #353c3d;
  padding: 2px 7px;
  border-radius: 4px;
}

.card-desc {
  font-size: 12px;
  line-height: 1.6;
  color: #a2aca6;
}

.tag-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag-list li {
  font: 10px var(--mono);
  color: #b7c2bc;
  background: #222728;
  border: 1px solid #32393a;
  padding: 2px 7px;
  border-radius: 4px;
}

.card-actions {
  margin-top: auto;
  padding-top: 8px;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px;
}

.card-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 560;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.card-btn.ghost {
  background: #222728;
  border: 1px solid #363e3f;
  color: #cbd4ce;
}

.card-btn.ghost:hover {
  background: #2b3233;
  border-color: #4a5556;
  color: #f2f7f3;
}

.card-btn.primary-action {
  background: #21362c;
  border: 1px solid #44745c;
  color: #cef5de;
}

.card-btn.primary-action:hover {
  background: var(--mint);
  border-color: var(--mint);
  color: #10261b;
}

/* ── 沉浸预览弹窗 ─────────────────────────────────────────────────────────── */

.inspect-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  padding: 24px;
  background: #080b0cd9;
  backdrop-filter: blur(8px);
}

.inspect-modal {
  width: min(1040px, 100%);
  max-height: min(720px, calc(100dvh - 48px));
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(290px, 340px);
  background: #191d1e;
  border: 1px solid #3a4242;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 26px 80px #00000099;
}

.inspect-stage {
  position: relative;
  min-height: 380px;
  aspect-ratio: 1;
  max-height: min(720px, calc(100dvh - 48px));
  width: 100%;
  background: #101314;
  overflow: hidden;
}

.inspect-stage.globe {
  cursor: grab;
  touch-action: none;
}

.inspect-stage.globe:active {
  cursor: grabbing;
}

.inspect-canvas {
  display: block;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.inspect-canvas.ready {
  opacity: 1;
}

.inspect-stage-hud {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  z-index: 2;
}

.hud-transport {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 6px;
  border-radius: 5px;
  background: #121717d9;
  border: 1px solid #35433c;
  backdrop-filter: blur(6px);
}

.hud-btn {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  display: grid;
  place-items: center;
  color: #bcebd0;
}

.hud-btn:hover {
  background: #2a3c32;
}

.hud-time {
  font: 11px var(--mono);
  font-variant-numeric: tabular-nums;
  color: #dff5e7;
  min-width: 52px;
  text-align: center;
}

.sphere-hint {
  margin-left: auto;
  font: 10.5px var(--mono);
  color: #d6e2dbcc;
  background: #101415bd;
  border: 1px solid #ffffff20;
  padding: 4px 8px;
  border-radius: 4px;
  backdrop-filter: blur(6px);
}

.inspect-info {
  display: flex;
  flex-direction: column;
  padding: 20px 22px;
  border-left: 1px solid #2d3435;
  background: #1b1f21;
  overflow-y: auto;
}

.inspect-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.inspect-eyebrow-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.inspect-titles {
  margin-top: 16px;
}

.inspect-titles h2 {
  font-size: 22px;
  line-height: 1.25;
  color: #f1f6f3;
}

.inspect-en {
  margin-top: 4px;
  font: 11.5px var(--mono);
  color: var(--card-tint);
}

.inspect-desc {
  margin-top: 14px;
  font-size: 12.5px;
  line-height: 1.72;
  color: #b1bbb5;
}

.inspect-specs {
  margin: 18px 0 0;
  padding: 14px 0;
  border-top: 1px solid #2c3334;
  border-bottom: 1px solid #2c3334;
  display: grid;
  gap: 10px;
}

.inspect-specs div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.inspect-specs dt {
  font-size: 11.5px;
  color: #88938d;
}

.inspect-specs dd {
  margin: 0;
  font: 11.5px var(--mono);
  color: #d8e1dc;
  text-align: right;
}

.inspect-tags {
  margin-top: 14px;
}

.inspect-footer {
  margin-top: auto;
  padding-top: 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.inspect-nav {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
}

.nav-step-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  border-radius: 5px;
  border: 1px solid #343c3d;
  background: #23282a;
  color: #cad3cd;
  font-size: 11.5px;
}

.nav-step-btn:hover:enabled {
  background: #2c3335;
  border-color: #495455;
}

.nav-counter {
  font: 10.5px var(--mono);
  color: #8f9b94;
}

.inspect-open-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 38px;
  width: 100%;
  font-size: 13px;
}

@media (max-width: 900px) {
  .showcase-shell {
    padding: 20px 18px 34px;
  }

  .inspect-modal {
    grid-template-columns: 1fr;
    max-height: calc(100dvh - 30px);
    overflow-y: auto;
  }

  .inspect-stage {
    min-height: 280px;
    max-height: 48vh;
    aspect-ratio: 4 / 3;
  }

  .inspect-info {
    border-left: 0;
    border-top: 1px solid #2d3435;
  }
}

@media (max-width: 600px) {
  .showcase-shell {
    padding: 16px 14px 28px;
  }

  .hero-title-row h1 {
    font-size: 21px;
  }

  .showcase-grid {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .inspect-backdrop {
    padding: 12px;
  }
}
</style>
