<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gpuServiceKey, type PreviewMode } from '../gpu'

const props = defineProps<{ resolution: number; mode: PreviewMode }>()
const frame = ref<HTMLDivElement>()
const canvasEl = ref<HTMLCanvasElement>()
const gpu = inject(gpuServiceKey)
if (!gpu) throw new Error('缺少 GPUService 上下文')

let observer: ResizeObserver | undefined
let yaw = 0
let drag: { x: number; yaw: number; id: number } | null = null

function syncSurface(): void {
  if (!frame.value || !canvasEl.value) return
  const { clientWidth: w, clientHeight: h } = frame.value
  if (w <= 0 || h <= 0) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2, props.resolution / Math.max(w, h))
  const width = Math.max(1, Math.round(w * ratio))
  const height = Math.max(1, Math.round(h * ratio))
  gpu!.attachMain(canvasEl.value, width, height, props.mode, yaw)
}

function startDrag(event: PointerEvent): void {
  if (props.mode !== 'sphere' || event.button !== 0 || !frame.value) return
  drag = { x: event.clientX, yaw, id: event.pointerId }
  frame.value.setPointerCapture(event.pointerId)
}

function moveDrag(event: PointerEvent): void {
  if (!drag || drag.id !== event.pointerId || !frame.value) return
  yaw = drag.yaw + ((event.clientX - drag.x) * Math.PI * 2) / Math.max(1, frame.value.clientWidth)
  syncSurface()
}

function endDrag(): void {
  drag = null
}

function keyRotate(event: KeyboardEvent): void {
  if (props.mode !== 'sphere' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
  event.preventDefault()
  event.stopPropagation()
  yaw += event.key === 'ArrowRight' ? 0.16 : -0.16
  syncSurface()
}

watch([() => props.mode, () => props.resolution], syncSurface)

onMounted(() => {
  observer = new ResizeObserver(syncSurface)
  if (frame.value) observer.observe(frame.value)
  syncSurface()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  gpu.detachMain(canvasEl.value)
})
</script>

<template>
  <div
    ref="frame"
    class="texture-preview"
    :class="{ globe: mode === 'sphere' }"
    role="img"
    :aria-label="mode === 'sphere' ? '球体纹理预览，拖动或使用左右方向键旋转' : '平面纹理预览'"
    :tabindex="mode === 'sphere' ? 0 : undefined"
    :title="mode === 'sphere' ? '拖动以旋转球体' : undefined"
    @pointerdown="startDrag"
    @pointermove="moveDrag"
    @pointerup="endDrag"
    @pointercancel="endDrag"
    @lostpointercapture="endDrag"
    @keydown="keyRotate"
  >
    <canvas ref="canvasEl" />
  </div>
</template>

<style scoped>
.texture-preview {
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #171817;
}
.texture-preview canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.texture-preview.globe {
  cursor: grab;
  touch-action: none;
}
.texture-preview.globe:active {
  cursor: grabbing;
}
.texture-preview:focus-visible {
  outline: 2px solid #a1ffd3;
  outline-offset: -2px;
}
</style>
