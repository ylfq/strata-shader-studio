import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { defaultGraph } from '../graph'
import { parseDocument, type DocumentState } from './document'

const storageKey = 'strata.shader.document.v1'
const historyLimit = 70

function loadDocument(): DocumentState {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) return parseDocument(saved)
  } catch {
    // 禁用本地存储、缓存损坏或版本不兼容时，仍可从默认材质开始编辑。
  }
  return { name: '琥珀单纯形', preset: 'amber', graph: defaultGraph() }
}

/** 文档是保存和撤销的唯一数据源。连续拖动或滑动期间只记录第一次修改前的快照。 */
export function useDocument() {
  const doc = ref<DocumentState>(loadDocument())
  const saveStatus = ref('已保存到本地')
  const history = ref<string[]>([])
  const future = ref<string[]>([])
  const canUndo = computed(() => history.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)
  let transaction = ''
  let saveTimer: ReturnType<typeof setTimeout> | undefined

  function endTransaction(): void {
    transaction = ''
  }

  function remember(key = ''): void {
    if (key && key === transaction) return
    const snapshot = JSON.stringify(doc.value)
    if (history.value.at(-1) !== snapshot) {
      history.value.push(snapshot)
      if (history.value.length > historyLimit) history.value.shift()
    }
    future.value = []
    transaction = key
  }

  function restore(source: string[], destination: string[]): void {
    const snapshot = source.pop()
    if (!snapshot) return
    endTransaction()
    destination.push(JSON.stringify(doc.value))
    // 快照仅由当前会话序列化生成。还原时保留内存文档中的全部字段。
    doc.value = JSON.parse(snapshot) as DocumentState
  }

  function undo(): void {
    restore(history.value, future.value)
  }

  function redo(): void {
    restore(future.value, history.value)
  }

  function persist(): void {
    clearTimeout(saveTimer)
    try {
      localStorage.setItem(storageKey, JSON.stringify(doc.value))
      saveStatus.value = '已保存到本地'
    } catch {
      saveStatus.value = '本地保存不可用'
    }
  }

  // 编辑过程中合并写入，离开页面或销毁组件前立即保存最后一次修改。
  watch(
    doc,
    () => {
      saveStatus.value = '保存中…'
      clearTimeout(saveTimer)
      saveTimer = setTimeout(persist, 320)
    },
    { deep: true }
  )

  onMounted(() => {
    persist()
    window.addEventListener('pagehide', persist)
    window.addEventListener('pointerdown', endTransaction, true)
  })
  onBeforeUnmount(() => {
    persist()
    window.removeEventListener('pagehide', persist)
    window.removeEventListener('pointerdown', endTransaction, true)
  })

  return { doc, saveStatus, canUndo, canRedo, remember, endTransaction, undo, redo }
}
