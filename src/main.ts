import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import UnsupportedPage from './components/UnsupportedPage.vue'
import { GPUService, gpuServiceKey } from './gpu'

async function detectAdapter(): Promise<GPUAdapter | null> {
  if (!window.isSecureContext || !navigator.gpu) return null
  try {
    return await navigator.gpu.requestAdapter()
  } catch {
    return null
  }
}

const adapter = await detectAdapter()
if (adapter) {
  const gpu = new GPUService()
  void gpu.init().catch(() => {
    void gpu.ctx.recover()
  })
  const app = createApp(App)
  app.provide(gpuServiceKey, gpu)
  app.mount('#app')
} else {
  createApp(UnsupportedPage).mount('#app')
}
