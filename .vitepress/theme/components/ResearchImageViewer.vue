<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

const route = useRoute()
const { frontmatter } = useData()
const activeImage = ref<{ src: string, alt: string, width: number, height: number } | null>(null)
const dialog = ref<HTMLDialogElement>()
const stage = ref<HTMLDivElement>()
const zoom = ref(1)
const viewport = ref({ width: 1200, height: 800 })
let observer: MutationObserver | undefined
let returnFocus: HTMLElement | null = null
let previousOverflow = ''
let isLocked = false
let isUnmounted = false

const fitScale = computed(() => activeImage.value ? Math.min(
  Math.max(160, viewport.value.width - 96) / activeImage.value.width,
  Math.max(160, viewport.value.height - 200) / activeImage.value.height,
  1
) : 1)
const renderWidth = computed(() => activeImage.value ? activeImage.value.width * fitScale.value * zoom.value : 0)
const renderHeight = computed(() => activeImage.value ? activeImage.value.height * fitScale.value * zoom.value : 0)
const zoomPercent = computed(() => Math.round(fitScale.value * zoom.value * 100))
const maxZoom = computed(() => Math.max(8, 1 / fitScale.value))

function updateViewport() {
  viewport.value = { width: window.innerWidth, height: window.innerHeight }
}

function enhanceImages() {
  if (!frontmatter.value.researchNote) return
  document.querySelectorAll<HTMLImageElement>('.vp-doc img').forEach(image => {
    if (image.closest('a') || image.dataset.researchZoom) return
    image.dataset.researchZoom = 'true'
    image.tabIndex = 0
    image.setAttribute('role', 'button')
    image.setAttribute('aria-label', `放大图片${image.alt ? `：${image.alt}` : ''}`)
    image.setAttribute('aria-haspopup', 'dialog')
  })
}

async function openImage(image: HTMLImageElement) {
  if (!image.complete || !image.naturalWidth || activeImage.value) return
  returnFocus = image
  updateViewport()
  zoom.value = 1
  activeImage.value = {
    src: image.currentSrc || image.src,
    alt: image.alt || '论文插图',
    width: image.naturalWidth,
    height: image.naturalHeight
  }
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  isLocked = true
  await nextTick()
  if (isUnmounted || !dialog.value) return
  dialog.value.showModal()
}

function closeImage() {
  if (!activeImage.value) return
  dialog.value?.close()
  activeImage.value = null
  if (isLocked) document.body.style.overflow = previousOverflow
  isLocked = false
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
  returnFocus = null
}

function onDocumentClick(event: MouseEvent) {
  const image = event.target instanceof Element ? event.target.closest<HTMLImageElement>('img[data-research-zoom]') : null
  if (image) {
    event.preventDefault()
    void openImage(image)
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const image = event.target instanceof HTMLImageElement && event.target.dataset.researchZoom ? event.target : null
  if (image) {
    event.preventDefault()
    void openImage(image)
  }
}

function onBackdropClick(event: MouseEvent) {
  if (event.target === dialog.value) closeImage()
}

async function changeZoom(value: number) {
  const scroller = stage.value
  const previousWidth = renderWidth.value
  const previousHeight = renderHeight.value
  const centerX = scroller ? (scroller.scrollLeft + scroller.clientWidth / 2) / Math.max(scroller.scrollWidth, 1) : .5
  const centerY = scroller ? (scroller.scrollTop + scroller.clientHeight / 2) / Math.max(scroller.scrollHeight, 1) : .5
  zoom.value = Math.min(maxZoom.value, Math.max(1, value))
  await nextTick()
  if (scroller && (previousWidth !== renderWidth.value || previousHeight !== renderHeight.value)) {
    scroller.scrollLeft = centerX * scroller.scrollWidth - scroller.clientWidth / 2
    scroller.scrollTop = centerY * scroller.scrollHeight - scroller.clientHeight / 2
  }
}

watch(() => route.path, async () => {
  closeImage()
  await nextTick()
  enhanceImages()
}, { flush: 'post' })

onMounted(() => {
  updateViewport()
  enhanceImages()
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('resize', updateViewport)
  observer = new MutationObserver(enhanceImages)
  const appRoot = document.querySelector('#app')
  if (appRoot) observer.observe(appRoot, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  isUnmounted = true
  closeImage()
  observer?.disconnect()
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.removeEventListener('resize', updateViewport)
})
</script>

<template>
  <Teleport to="body">
    <dialog v-if="activeImage" ref="dialog" class="research-image-viewer" aria-labelledby="research-image-caption" @cancel.prevent="closeImage" @click="onBackdropClick">
      <div class="viewer-shell">
        <header class="viewer-header">
          <p id="research-image-caption">{{ activeImage.alt }}</p>
          <button type="button" class="viewer-close" aria-label="关闭图片预览" autofocus @click="closeImage">×</button>
        </header>
        <div class="viewer-controls" aria-label="图片缩放">
          <button type="button" aria-label="缩小图片" :disabled="zoom <= 1" @click="changeZoom(zoom / 1.5)">−</button>
          <span class="zoom-level" aria-live="polite">{{ zoomPercent }}%</span>
          <button type="button" aria-label="放大图片" :disabled="zoom >= maxZoom" @click="changeZoom(zoom * 1.5)">+</button>
          <span class="control-divider" aria-hidden="true"></span>
          <button type="button" @click="changeZoom(1)">适应屏幕</button>
          <button type="button" @click="changeZoom(1 / fitScale)">原始大小</button>
          <a :href="activeImage.src" target="_blank" rel="noopener noreferrer">打开原图 ↗</a>
        </div>
        <div ref="stage" class="viewer-stage" tabindex="0" aria-label="放大后可滚动查看图片">
          <div class="image-canvas" :style="{ width: `${renderWidth + 48}px`, height: `${renderHeight + 48}px` }">
            <img :src="activeImage.src" :alt="activeImage.alt" :style="{ width: `${renderWidth}px`, height: `${renderHeight}px` }" />
          </div>
        </div>
        <p class="viewer-hint">放大后可滚动查看细节 · 按 Esc 关闭</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.research-image-viewer { inset: 0; margin: auto; padding: 0; width: calc(100vw - 32px); height: calc(100dvh - 32px); max-width: 1600px; max-height: none; border: 1px solid var(--vp-c-divider); border-radius: 14px; background: var(--vp-c-bg); color: var(--vp-c-text-1); box-shadow: 0 20px 100px rgba(0,0,0,.35); }
.research-image-viewer::backdrop { background: rgba(7, 12, 20, .78); backdrop-filter: blur(5px); }
.viewer-shell { display: flex; flex-direction: column; height: 100%; }
.viewer-header { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 20px 8px; }
.viewer-header p { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; }
.viewer-close { width: 36px; height: 36px; flex: none; border-radius: 8px; font-size: 28px; line-height: 1; cursor: pointer; color: var(--vp-c-text-2); }
.viewer-close:hover { background: var(--vp-c-bg-soft); }
.viewer-controls { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 4px; padding: 0 20px 12px; border-bottom: 1px solid var(--vp-c-divider); }
.viewer-controls button, .viewer-controls a { padding: 5px 9px; border: 1px solid var(--vp-c-divider); border-radius: 6px; background: var(--vp-c-bg-soft); color: var(--vp-c-text-2); font-size: 12px; line-height: 1.7; text-decoration: none; cursor: pointer; }
.viewer-controls button:disabled { opacity: .35; cursor: default; }
.viewer-controls button:hover:not(:disabled), .viewer-controls a:hover { color: var(--vp-c-brand-1); border-color: var(--vp-c-brand-1); }
.viewer-controls a { margin-left: auto; }
.zoom-level { min-width: 45px; text-align: center; color: var(--vp-c-text-2); font-size: 12px; font-variant-numeric: tabular-nums; }
.control-divider { width: 1px; height: 20px; background: var(--vp-c-divider); margin: 0 5px; }
.viewer-stage { min-height: 0; flex: 1; overflow: auto; background: var(--vp-c-bg-soft); overscroll-behavior: contain; }
.image-canvas { display: grid; place-items: center; min-width: 100%; min-height: 100%; box-sizing: border-box; padding: 24px; }
.image-canvas img { display: block; max-width: none; object-fit: contain; background: white; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
.viewer-hint { flex: none; margin: 0; padding: 8px 16px; text-align: center; color: var(--vp-c-text-3); font-size: 11px; }
button:focus-visible, a:focus-visible, .viewer-stage:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
@media (max-width: 640px) {
  .research-image-viewer { width: calc(100vw - 12px); height: calc(100dvh - 12px); border-radius: 10px; }
  .viewer-header { padding: 10px 12px 4px; }
  .viewer-header p { font-size: 12px; }
  .viewer-controls { padding: 0 12px 10px; gap: 4px; }
  .viewer-controls button, .viewer-controls a { padding: 5px 7px; font-size: 11px; }
  .control-divider { margin: 0 2px; }
  .viewer-controls a { margin-left: 4px; }
}
</style>
