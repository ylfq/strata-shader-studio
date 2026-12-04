import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

/** 所有时间节点共用同一播放位置。逐帧更新只影响预览，避免触发保存和撤销。 */
export function usePlayback(hasTimeNode: Readonly<Ref<boolean>>) {
  const seconds = ref(0)
  const playing = ref(false)
  let frame = 0
  let origin = 0
  let lastFrame = 0

  function stopFrames() {
    cancelAnimationFrame(frame)
    frame = 0
  }
  function tick(now: number) {
    if (!playing.value || document.hidden) return
    if (now - lastFrame >= 1000 / 30 - 1) {
      seconds.value = Math.max(0, (now - origin) / 1000)
      lastFrame = now
    }
    frame = requestAnimationFrame(tick)
  }
  // 重新显示页面时，从暂停位置重建起点，跳过页面隐藏期间的时间。
  function sync() {
    stopFrames()
    if (!document.hidden && hasTimeNode.value && playing.value) {
      origin = performance.now() - seconds.value * 1000
      lastFrame = 0
      frame = requestAnimationFrame(tick)
    }
  }
  function play(state: boolean) {
    playing.value = hasTimeNode.value && state
    sync()
  }
  function seek(to: number) {
    if (!Number.isFinite(to) || to < 0) return
    play(false)
    seconds.value = to
  }
  function restart() {
    seconds.value = 0
    play(hasTimeNode.value && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  }
  watch(hasTimeNode, restart)
  onMounted(() => {
    restart()
    document.addEventListener('visibilitychange', sync)
  })
  onBeforeUnmount(() => {
    stopFrames()
    document.removeEventListener('visibilitychange', sync)
  })
  return { seconds, playing, play, seek, restart }
}
