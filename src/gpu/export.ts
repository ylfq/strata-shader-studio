import { RenderTarget, RGBAFormat, UnsignedByteType, type Node } from 'three/webgpu'
import { indexResolvedGraph, type Graph } from '../graph'
import type { GPUContext } from './context'
import { makeExportMaterial } from './expression'
import type { UniformStore } from './uniforms'

/**
 * 使用共享 GPU 渲染器在离屏 RenderTarget 中渲染当前图并回读 RGBA8 像素。
 * 导出材质不做 sRGBTransferEOTF，输出字节等于 clamp(rgb) * 255。
 */
export async function renderGraphPixels(
  ctx: GPUContext,
  store: UniformStore,
  resolvedGraph: Graph,
  width: number,
  height = width,
  seconds = 0,
  coordOverride?: { x: Node<'float'>; y: Node<'float'> },
): Promise<Uint8ClampedArray> {
  const renderer = ctx.renderer
  if (!renderer || ctx.status.value !== 'ready') {
    throw new Error('WebGPU 渲染器未就绪')
  }
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const index = indexResolvedGraph(resolvedGraph)
  const outputNode = resolvedGraph.nodes.find(n => n.kind === 'output')

  const usedUniforms = new Set<string>()
  const material = makeExportMaterial(index, outputNode?.id, outputNode?.kind, store, usedUniforms, coordOverride)
  const rt = new RenderTarget(w, h, {
    format: RGBAFormat,
    type: UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  })

  const previousSeconds = store.seconds.value
  try {
    store.sync(resolvedGraph, index.nodes)
    store.seconds.value = seconds
    ctx.renderToTarget(material, rt)
  } finally {
    store.seconds.value = previousSeconds
  }

  try {
    const raw = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)
    return new Uint8ClampedArray(raw.buffer, raw.byteOffset, w * h * 4)
  } finally {
    rt.dispose()
    material.dispose()
    store.release(usedUniforms)
  }
}

export async function renderGraphBlob(
  ctx: GPUContext,
  store: UniformStore,
  resolvedGraph: Graph,
  width: number,
  height = width,
  seconds = 0,
  coordOverride?: { x: Node<'float'>; y: Node<'float'> },
): Promise<Blob> {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const pixels = await renderGraphPixels(ctx, store, resolvedGraph, w, h, seconds, coordOverride)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx2d = canvas.getContext('2d')
  if (!ctx2d) throw new Error('无法创建导出画布上下文')
  const imageData = new ImageData(new Uint8ClampedArray(pixels), w, h)
  ctx2d.putImageData(imageData, 0, 0)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('无法生成 PNG 图像'))), 'image/png')
  })
}

export async function exportGraphPNG(
  ctx: GPUContext,
  store: UniformStore,
  resolvedGraph: Graph,
  size: number,
  seconds: number,
  filename = 'procedural-texture.png',
): Promise<void> {
  const blob = await renderGraphBlob(ctx, store, resolvedGraph, size, size, seconds)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
