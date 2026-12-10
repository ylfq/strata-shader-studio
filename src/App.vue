<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GraphCanvas from './components/GraphCanvas.vue'
import Icon from './components/Icon.vue'
import NodeInspector from './components/NodeInspector.vue'
import NodeLibrary from './components/NodeLibrary.vue'
import ShowcaseGallery from './components/ShowcaseGallery.vue'
import TexturePreview from './components/TexturePreview.vue'
import { definitionOf, inputsOf, nodeLabel, outputsOf, paramsOf, type Kind, type PortType } from './graph'
import { gpuServiceKey } from './gpu'
import { parseDocument, serializeDocument } from './editor/document'
import { resolveDrivenParam, type DrivenParamState } from './editor/drivenValues'
import { portTypes } from './editor/portTypes'
import { showcaseCases, showcaseGraph, showcaseInfo, type ShowcaseId } from './editor/showcase'
import { useGraphEditor } from './editor/useGraphEditor'
import { usePlayback } from './editor/usePlayback'

// 根组件协调面板、对话框、快捷键与共享 WebGPU 服务。
const baseUrl = import.meta.env.BASE_URL
const injectedGpu = inject(gpuServiceKey)
if (!injectedGpu) throw new Error('缺少 GPUService 上下文')
const gpu = injectedGpu

const viewport = ref<InstanceType<typeof GraphCanvas>>()
const library = ref<InstanceType<typeof NodeLibrary>>()
const upload = ref<HTMLInputElement>()
const dialog = ref<HTMLDialogElement>()

const {
  doc,
  graph,
  resolved,
  selected,
  current,
  drivenInputs,
  compatibleNodeSignatures,
  saveStatus,
  canUndo,
  canRedo,
  undo,
  redo,
  endTransaction,
  replaceDocument,
  renameDocument,
  select,
  addNode,
  move,
  removeNode,
  connect,
  disconnect,
  togglePreview,
  editNodeParam,
  setNodeSignature,
  resetParams,
} = useGraphEditor()

type StudioView = 'studio' | 'showcase'
const readHashView = (): StudioView => (window.location.hash === '#showcase' ? 'showcase' : 'studio')
const view = ref<StudioView>(readHashView())

type DialogKind = 'help' | 'export' | 'document'
const modal = ref<DialogKind | ''>('')
const rename = ref('')
const mode = ref<'plane' | 'sphere'>('plane')
const resolution = ref(1024)
const expanded = ref(false)
const mobile = ref<'graph' | 'library' | 'inspector'>('graph')
const busy = ref(false)
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined

const mat = computed(() => showcaseInfo(doc.value.preset))
const hasTimeNode = computed(() => graph.value.nodes.some((n) => definitionOf(n.kind).animated))
const studioTimeActive = computed(() => view.value === 'studio' && hasTimeNode.value)
const { seconds, playing, play, seek, restart } = usePlayback(studioTimeActive)

watch(resolved, (next) => gpu.setGraph(next), { immediate: true })
watch(
  () => resolved.value.nodes.map((node) => node.params),
  () => gpu.syncParams(resolved.value),
  { deep: true },
)
watch(selected, (id) => gpu.setSelected(id), { immediate: true })
watch(seconds, (t) => gpu.setSeconds(t), { immediate: true })

const gpuStatus = computed(() => gpu.ctx.status.value)
const statusLabel = computed(() => {
  switch (gpuStatus.value) {
    case 'initializing':
      return '渲染器初始化中'
    case 'ready':
      return '渲染器就绪'
    case 'lost':
    case 'recovering':
      return '显卡已重置，正在恢复'
    case 'failed':
      return '图形设备不可用'
  }
})
const showRecoveryOverlay = computed(
  () => gpuStatus.value === 'lost' || gpuStatus.value === 'recovering' || gpuStatus.value === 'failed',
)

const legend = computed(() => {
  const used = new Set<PortType>()
  for (const node of resolved.value.nodes) {
    for (const output of outputsOf(node)) used.add(output.type)
    for (const input of inputsOf(node)) used.add(input.type)
  }
  return (Object.keys(portTypes) as PortType[])
    .filter((type) => used.has(type))
    .map((type) => portTypes[type])
})

const drivenStates = computed(() => {
  const states = new Map<string, DrivenParamState>()
  const node = current.value
  if (!node) return states
  const nodesById = new Map(resolved.value.nodes.map((n) => [n.id, n]))
  const paramsByKey = new Map(paramsOf(node).map((p) => [p.key, p]))
  const portReadouts = gpu.readoutKernel.portValues.value
  const spatialNodes = gpu.spatialNodes.value
  for (const edge of resolved.value.edges) {
    if (edge.to !== node.id) continue
    const param = paramsByKey.get(edge.input)
    const source = nodesById.get(edge.from)
    if (!param || !source) continue
    states.set(edge.input, resolveDrivenParam(param, source, edge.output, portReadouts, spatialNodes))
  }
  return states
})

function notify(message: string): void {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = ''
  }, 2600)
}

function add(kind: Kind, signature?: string): void {
  const added = addNode(kind, viewport.value?.centerPoint() ?? { x: 220, y: 160 }, false, signature)
  mobile.value = 'graph'
  notify(added ? '已添加' + nodeLabel({ kind, signature }) : '当前节点图已有纹理输出')
}

function addAt(kind: Kind, x: number, y: number, signature?: string): void {
  const added = addNode(kind, { x, y }, true, signature)
  mobile.value = 'graph'
  notify(added ? '已添加' + nodeLabel({ kind, signature }) : '当前节点图已有纹理输出')
}

function remove(): void {
  if (current.value?.kind === 'output') notify('节点图需要保留一个输出节点')
  else removeNode()
}

function resetCurrent(): void {
  resetParams()
  notify('已恢复节点默认参数')
}

function syncViewFromLocation(): void {
  const next = readHashView()
  if (view.value !== next) {
    expanded.value = false
    view.value = next
    if (next === 'studio') nextTick(() => viewport.value?.fit())
  }
}

function switchView(next: StudioView): void {
  if (view.value === next) return
  expanded.value = false
  view.value = next
  const targetHash = next === 'showcase' ? '#showcase' : ''
  if (window.location.hash !== targetHash) {
    window.history.pushState(null, '', targetHash || window.location.pathname + window.location.search)
  }
  if (next === 'studio') {
    nextTick(() => viewport.value?.fit())
  }
}

function fitNewDocument(): void {
  restart()
  nextTick(() => viewport.value?.fit())
}

function openShowcaseCase(id: ShowcaseId): void {
  const item = showcaseInfo(id)
  replaceDocument({ name: item.title, preset: id, graph: showcaseGraph(id) })
  switchView('studio')
  fitNewDocument()
  notify(`已载入案例「${item.title}」，可撤销此操作`)
}

function focusLibrary(): void {
  mobile.value = 'library'
  library.value?.focusSearch()
}

async function showDialog(type: DialogKind): Promise<void> {
  if (type === 'document') rename.value = doc.value.name
  modal.value = type
  await nextTick()
  dialog.value?.showModal()
}

function closeDialog(): void {
  dialog.value?.close()
  modal.value = ''
}

function saveName(): void {
  const name = rename.value.trim()
  if (!name) return
  renameDocument(name)
  closeDialog()
}

async function exportPNG(): Promise<void> {
  if (busy.value || gpuStatus.value !== 'ready') return
  busy.value = true
  try {
    await gpu.exportPNG(resolution.value, seconds.value, doc.value.name + '.png')
    closeDialog()
    notify('PNG 纹理已导出')
  } catch {
    notify('无法导出纹理，请重试')
  } finally {
    busy.value = false
  }
}

function exportJSON(): void {
  const file = new Blob([serializeDocument(doc.value)], { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = doc.value.name + '.strata.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  closeDialog()
  notify('节点图已导出')
}

async function importJSON(event: Event): Promise<void> {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  const file = input.files?.[0]
  if (!file) return
  try {
    if (file.size > 2_000_000) throw new Error('节点图文件过大')
    const next = parseDocument(await file.text())
    next.name = next.name.slice(0, 60)
    replaceDocument(next, next.graph.nodes[0]?.id)
    closeDialog()
    fitNewDocument()
    notify('已打开节点图')
  } catch {
    notify('无法读取文件，请选择有效的 Strata 节点图 JSON')
  } finally {
    input.value = ''
  }
}

function shortcuts(event: KeyboardEvent): void {
  if (view.value !== 'studio' || modal.value || document.querySelector('dialog[open]')) return
  if (event.key === 'Escape') {
    expanded.value = false
    return
  }
  if (event.target instanceof HTMLElement && event.target.matches('input, select, textarea')) return
  const key = event.key.toLowerCase()
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z' || key === 'y') {
      event.preventDefault()
      if (key === 'y' || event.shiftKey) redo()
      else undo()
    }
    return
  }
  if (event.altKey) return
  if (key === '/' || key === 'a') {
    event.preventDefault()
    focusLibrary()
  } else if (key === 'delete' || key === 'backspace') {
    event.preventDefault()
    remove()
  } else if (key === 'f') viewport.value?.fit()
  else if (key === '?') showDialog('help')
}

onMounted(() => {
  window.addEventListener('keydown', shortcuts)
  window.addEventListener('hashchange', syncViewFromLocation)
  window.addEventListener('popstate', syncViewFromLocation)
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  window.removeEventListener('keydown', shortcuts)
  window.removeEventListener('hashchange', syncViewFromLocation)
  window.removeEventListener('popstate', syncViewFromLocation)
})

const tips = [
  ['搜索节点', '/'],
  ['平移画布', '空格 + 拖动'],
  ['缩放画布', '滚轮'],
  ['适应画布', 'F'],
  ['删除选中节点', 'Delete'],
  ['撤销 / 重做', 'Ctrl Z / Ctrl Shift Z'],
]
</script>
<template>
  <div class="studio">
    <header class="topbar">
      <div class="brand" aria-label="Strata Shader Studio">
        <img :src="baseUrl + 'favicon.svg'" width="34" height="34" alt="" />
        <div class="wordmark">
          <strong>Strata</strong>
          <small>SHADER STUDIO</small>
        </div>
      </div>
      <nav class="view-tabs" aria-label="主工作视图">
        <button
          type="button"
          class="view-tab"
          :class="{ active: view === 'studio' }"
          :aria-current="view === 'studio' ? 'page' : undefined"
          @click="switchView('studio')"
        >
          <Icon name="nodes" :size="15" />
          <span>设计台</span>
        </button>
        <button
          type="button"
          class="view-tab"
          :class="{ active: view === 'showcase' }"
          :aria-current="view === 'showcase' ? 'page' : undefined"
          @click="switchView('showcase')"
        >
          <Icon name="sparkles" :size="15" />
          <span>案例库</span>
          <small class="tab-count">{{ showcaseCases.length }}</small>
        </button>
      </nav>
      <div v-if="view === 'studio'" class="breadcrumb">
        <Icon name="folder" :size="16" />
        <span>工作空间</span>
        <i>/</i>
        <button class="document-button" title="项目设置" @click="showDialog('document')">
          {{ doc.name }}
          <Icon name="chevron" :size="13" />
        </button>
      </div>
      <div class="top-actions">
        <template v-if="view === 'studio'">
          <span class="saved">
            <span class="status-dot" />
            {{ saveStatus }}
          </span>
          <button class="export-button" @click="showDialog('export')">
            <Icon name="export" :size="16" />
            导出
            <Icon name="chevron" :size="13" />
          </button>
        </template>
        <button v-else type="button" class="return-studio-button" @click="switchView('studio')">
          <Icon name="nodes" :size="14" />
          <span>返回设计台</span>
          <small>{{ doc.name }}</small>
        </button>
      </div>
    </header>
    <nav v-if="view === 'studio'" class="mobile-tabs" aria-label="工作台面板">
      <button
        v-for="tab in ['library', 'graph', 'inspector'] as const"
        :key="tab"
        :class="{ active: mobile === tab }"
        @click="mobile = tab"
      >
        <Icon :name="tab === 'library' ? 'library' : tab === 'graph' ? 'nodes' : 'sliders'" :size="15" />
        {{ tab === 'library' ? '节点库' : tab === 'graph' ? '画布' : '预览与属性' }}
      </button>
    </nav>
    <ShowcaseGallery v-if="view === 'showcase'" :active-preset="doc.preset" @open="openShowcaseCase" />
    <main v-else class="workbench" :data-mobile="mobile">
      <NodeLibrary ref="library" @add="add" @help="showDialog('help')" />
      <section class="workspace">
        <header class="workspace-head">
          <div class="canvas-heading">
            <div class="eyebrow mint">
              <span class="eyebrow-line" />
              GRAPH EDITOR
            </div>
            <div class="canvas-heading-line">
              <h1>节点画布</h1>
              <ul class="port-legend" aria-label="端口与连线类型图例">
                <li
                  v-for="type in legend.slice(0, 3)"
                  :key="type.shader"
                  :style="{ '--type-color': type.color }"
                  :title="type.name + ' · ' + type.shader"
                >
                  <i aria-hidden="true" />
                  <span>{{ type.shader }}</span>
                </li>
                <li
                  v-if="legend.length > 3"
                  :title="
                    legend
                      .slice(3)
                      .map((t) => t.shader)
                      .join(', ')
                  "
                >
                  +{{ legend.length - 3 }}
                </li>
              </ul>
            </div>
          </div>
          <div class="workspace-tools">
            <span class="graph-count">
              {{ graph.nodes.length }} 节点
              <i>·</i>
              {{ graph.edges.length }} 连接
            </span>
            <span class="separator" />
            <button
              class="icon-button"
              title="撤销 (Ctrl+Z)"
              aria-label="撤销"
              :disabled="!canUndo"
              @click="undo"
            >
              <Icon name="undo" :size="16" />
            </button>
            <button
              class="icon-button"
              title="重做 (Ctrl+Shift+Z)"
              aria-label="重做"
              :disabled="!canRedo"
              @click="redo"
            >
              <Icon name="redo" :size="16" />
            </button>
          </div>
        </header>
        <div class="canvas-wrap">
          <GraphCanvas
            ref="viewport"
            :graph="resolved"
            :selected="selected"
            @select="select"
            @move="move"
            :connect="connect"
            @disconnect="disconnect"
            @add="focusLibrary"
            @drop-node="addAt"
            @toggle-preview="togglePreview"
            @edit-param="editNodeParam"
            @finish-edit="endTransaction"
          />
        </div>
      </section>

      <aside class="inspector-panel">
        <section class="preview-section" :class="{ expanded }">
          <header class="sub-head">
            <div class="title-pair">
              <div class="eyebrow">MATERIAL VIEWER</div>
              <h2>材质预览</h2>
            </div>
            <span class="live-tag">
              <span class="status-dot" />
              LIVE
            </span>
          </header>
          <div class="preview-frame">
            <TexturePreview :resolution="resolution" :mode="mode" />
            <div class="frame-mark tl" />
            <div class="frame-mark tr" />
            <div class="frame-mark bl" />
            <div class="frame-mark br" />
            <div v-if="mode === 'plane'" class="preview-caption">
              <span>{{ mat.code.replace('—', ' / ') }}</span>
              <strong>{{ mat.en }}</strong>
            </div>
            <button
              class="expand-button"
              :title="expanded ? '收起预览' : '放大预览'"
              :aria-label="expanded ? '收起预览' : '放大预览'"
              @click="expanded = !expanded"
            >
              <Icon :name="expanded ? 'close' : 'expand'" :size="14" />
            </button>
          </div>
          <div class="preview-controls">
            <div class="segmented" aria-label="预览形状">
              <button
                :class="{ active: mode === 'plane' }"
                :aria-pressed="mode === 'plane'"
                @click="mode = 'plane'"
              >
                <Icon name="plane" :size="13" />
                平面
              </button>
              <button
                :class="{ active: mode === 'sphere' }"
                :aria-pressed="mode === 'sphere'"
                @click="mode = 'sphere'"
              >
                <Icon name="sphere" :size="14" />
                球体
              </button>
            </div>
            <label class="select-wrap">
              <select v-model.number="resolution" aria-label="输出分辨率">
                <option v-for="s in [256, 512, 1024, 2048]" :key="s" :value="s">{{ s }} px</option>
              </select>
              <Icon name="chevron" :size="12" />
            </label>
          </div>
          <div v-if="hasTimeNode" class="playback" role="group" aria-label="动画播放控制">
            <button
              class="transport"
              :title="playing ? '暂停动画' : '播放动画'"
              :aria-label="playing ? '暂停动画' : '播放动画'"
              @click="play(!playing)"
            >
              <Icon :name="playing ? 'pause' : 'play'" :size="14" />
            </button>
            <span class="playback-label">动画时间</span>
            <label class="time-readout" title="输入秒数以定位到一帧">
              <input
                type="number"
                min="0"
                step="0.01"
                aria-label="动画时间（秒）"
                :value="seconds.toFixed(2)"
                @focus="play(false)"
                @change="seek(Number(($event.target as HTMLInputElement).value))"
                @keydown.enter="($event.target as HTMLInputElement).blur()"
              />
              <span>s</span>
            </label>
            <button class="time-reset" title="暂停并归零" aria-label="暂停并归零" @click="seek(0)">
              <Icon name="rewind" :size="14" />
            </button>
          </div>
          <p v-if="gpu.ctx.lastError.value" class="inline-error">{{ gpu.ctx.lastError.value }}</p>
        </section>
        <NodeInspector
          :current="current"
          :driven-inputs="drivenInputs"
          :driven-states="drivenStates"
          :compatible-signatures="compatibleNodeSignatures"
          @edit="editNodeParam"
          @change-signature="setNodeSignature"
          @finish="endTransaction"
          @reset="resetCurrent"
          @remove="remove"
        />
      </aside>
    </main>
    <footer class="statusbar">
      <span class="status-caption">
        <span class="status-dot" :class="{ warning: gpuStatus !== 'ready' }" />
        {{ statusLabel }}
      </span>
      <i />
      <span>
        <Icon name="cpu" :size="12" />
        WebGPU
      </span>
      <span class="right-status">
        <span class="status-foot-code">THREE.JS / TSL / WGSL</span>
        <i />
        <span>本地工作区</span>
      </span>
    </footer>

    <div v-if="showRecoveryOverlay" class="gpu-overlay" role="alertdialog" aria-modal="true" :aria-label="statusLabel">
      <div class="gpu-overlay-card">
        <div class="eyebrow mint">WEBGPU DEVICE</div>
        <h2>{{ gpuStatus === 'failed' ? '图形设备恢复失败' : '显卡已重置，正在恢复…' }}</h2>
        <p>
          {{
            gpuStatus === 'failed'
              ? '连续多次重建 WebGPU 设备未成功。文档与参数均已安全保留，可尝试手动重新连接显卡。'
              : '正在重新初始化渲染器并恢复所有画布与着色器管线，节点图数据不会丢失。'
          }}
        </p>
        <button v-if="gpuStatus === 'failed'" class="primary retry-btn" @click="gpu.ctx.retry()">重试连接显卡</button>
      </div>
    </div>

    <div v-if="toast" class="toast" role="status">
      <Icon name="activity" :size="16" />
      {{ toast }}
    </div>

    <dialog
      ref="dialog"
      class="dialog"
      @cancel="modal = ''"
      @close="modal = ''"
      @click="$event.target === dialog && closeDialog()"
    >
      <div v-if="modal" class="dialog-inner">
        <header>
          <div>
            <div class="eyebrow mint">STRATA STUDIO</div>
            <h2>
              {{ modal === 'help' ? '操作与快捷键' : modal === 'export' ? '导出纹理与节点图' : '项目设置' }}
            </h2>
          </div>
          <button class="icon-button" aria-label="关闭" @click="closeDialog">
            <Icon name="close" :size="18" />
          </button>
        </header>
        <template v-if="modal === 'help'">
          <p>
            从左侧点击或直接拖拽节点到画布即可创建节点，拖动标题调整位置。点击标题上的眼睛可切换独立预览。参数可在节点上编辑，也可由连线驱动。悬停端口或通过
            Tab 聚焦可查看数据类型。
          </p>
          <div class="shortcut" v-for="t in tips" :key="t[0]">
            <span>{{ t[0] }}</span>
            <kbd>{{ t[1] }}</kbd>
          </div>
        </template>
        <template v-else-if="modal === 'export'">
          <p>导出当前输出节点的平面纹理，或保存可继续编辑的节点图。</p>
          <label class="dialog-resolution">
            纹理尺寸
            <select v-model.number="resolution">
              <option v-for="s in [256, 512, 1024, 2048]" :key="s" :value="s">{{ s }} × {{ s }}</option>
            </select>
          </label>
          <button class="dialog-choice" :disabled="busy || gpuStatus !== 'ready'" @click="exportPNG">
            <Icon name="image" />
            <span>
              <strong>{{ busy ? '正在生成 PNG…' : '导出 PNG 纹理' }}</strong>
              <small>{{ hasTimeNode ? '按下导出时保存当前动画帧' : '按所选分辨率保存图像' }}</small>
            </span>
            <Icon name="export" :size="16" />
          </button>
          <button class="dialog-choice" @click="exportJSON">
            <Icon name="json" />
            <span>
              <strong>导出节点图</strong>
              <small>包含连接与参数的 JSON 项目文件</small>
            </span>
            <Icon name="export" :size="16" />
          </button>
        </template>
        <template v-else>
          <label class="rename-label">
            项目名称
            <input v-model="rename" maxlength="60" @keydown.enter="saveName" />
          </label>
          <div class="document-controls">
            <button @click="upload?.click()">
              <Icon name="folder" :size="15" />
              打开节点图
            </button>
            <button class="primary" :disabled="!rename.trim()" @click="saveName">保存名称</button>
          </div>
        </template>
      </div>
    </dialog>
    <input ref="upload" hidden type="file" accept=".json,application/json" @change="importJSON" />
  </div>
</template>

<style scoped>
.status-dot.warning {
  background: #e7c28e;
}

.gpu-overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 24px;
  background: #0b0e0ecc;
  backdrop-filter: blur(4px);
}

.gpu-overlay-card {
  width: min(420px, 100%);
  padding: 24px 26px;
  border-radius: 10px;
  background: var(--panel);
  border: 1px solid #434d47;
  box-shadow: 0 20px 60px #0009;
}

.gpu-overlay-card h2 {
  margin-top: 6px;
  font-size: 18px;
}

.gpu-overlay-card p {
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--muted);
}

.retry-btn {
  margin-top: 16px;
  padding: 8px 16px;
  font-size: 12.5px;
}
</style>
