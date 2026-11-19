<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CascadeReader from '../components/reader/CascadeReader.vue'
import DearFlipBook from '../components/reader/DearFlipBook.vue'
import ImmersiveBook from '../components/reader/ImmersiveBook.vue'
import type { MangaProject, ReaderChapter, ReaderPage, ReaderVolume, ReadingUnit } from '../types/manga'

interface VolumeBookPage {
  chapterId?: string
  id: string
  image: string
  pageNumber: number
  thumbnail: string
  title: string
}

interface ChapterRange {
  chapter: ReaderChapter
  chapterId: string
  endPage: number
  startPage: number
}

interface ChapterJumpCard {
  chapterId?: string
  id: string
  label: string
  pageNumber: number
  subtitle: string
  thumbnail: string
}

interface SpreadBookHandle {
  goToPage: (page: number) => void
  next: () => void
  prev: () => void
  resetZoom: () => void
  resize: () => void
}

interface SingleBookHandle {
  refreshLayout: () => void
  resetZoom: () => void
}

interface CascadeReaderHandle {
  refreshLayout: () => void
  resetZoom: () => void
}

const props = defineProps<{
  project: MangaProject
  initialSelection?: {
    volumeId?: string
    chapterId?: string
  }
}>()

const emit = defineEmits<{
  backToLibrary: []
}>()

const initialVolume =
  props.project.volumes.find((volume) => volume.id === props.initialSelection?.volumeId) ??
  props.project.volumes[0]

const selectedVolumeId = ref(initialVolume?.id ?? '')
const selectedChapterId = ref(
  props.initialSelection?.chapterId ??
    initialVolume?.chapters.find((chapter) => !chapter.viewer?.hideInReaderSelectors)?.id ??
    initialVolume?.chapters[0]?.id ??
    ''
)
const displayMode = ref<'single' | 'spread' | 'cascade'>('spread')
const currentUnitIndex = ref(0)
const currentBookPage = ref(1)
const thumbnailsOpen = ref(true)
const readerRootRef = ref<HTMLElement | null>(null)
const viewportContentRef = ref<HTMLElement | null>(null)
const thumbDrawerRef = ref<HTMLElement | null>(null)
const drawerToggleRef = ref<HTMLElement | null>(null)
const singleBookRef = ref<SingleBookHandle | null>(null)
const spreadBookRef = ref<SpreadBookHandle | null>(null)
const cascadeReaderRef = ref<CascadeReaderHandle | null>(null)
const syncingChapterFromBook = ref(false)
const fallbackFullscreen = ref(false)
const isFullscreen = ref(false)
const swallowViewportClickOnce = ref(false)
const prefetchedAssets = new Set<string>()

const selectedVolume = computed(
  () => props.project.volumes.find((volume) => volume.id === selectedVolumeId.value) ?? props.project.volumes[0]
)

const selectedChapter = computed(() => {
  const chapter = selectedVolume.value?.chapters.find((item) => item.id === selectedChapterId.value)
  return chapter ?? selectedVolume.value?.chapters[0]
})

const createSingleUnits = (pages: ReaderPage[]): ReadingUnit[] =>
  pages.map((page) => ({
    id: page.id,
    full: page,
  }))

const getSingleViewPages = (pages: ReaderPage[]) =>
  pages.filter((page) => !page.viewer?.hideInSinglePageMode)

const getSelectableChapters = (volume?: ReaderVolume) =>
  volume?.chapters.filter((chapter) => !chapter.viewer?.hideInReaderSelectors) ?? []

const getDefaultChapterId = (volume?: ReaderVolume) =>
  getSelectableChapters(volume)[0]?.id ?? volume?.chapters[0]?.id ?? ''

const selectableChapters = computed(() => getSelectableChapters(selectedVolume.value))

const readingUnits = computed(() =>
  createSingleUnits(getSingleViewPages(selectedChapter.value?.pages ?? []))
)

const currentUnit = computed(() => readingUnits.value[currentUnitIndex.value])
const cascadePages = computed(
  () => readingUnits.value.map((unit) => unit.full).filter((page): page is ReaderPage => Boolean(page))
)

const createVolumeBook = (volume?: ReaderVolume) => {
  if (!volume) {
    return {
      chapterRanges: [] as ChapterRange[],
      chapterStarts: {} as Record<string, number>,
      jumpCards: [] as ChapterJumpCard[],
      pages: [] as VolumeBookPage[],
    }
  }

  const pages: VolumeBookPage[] = [
    {
      id: `${volume.id}-cover`,
      image: volume.cover,
      pageNumber: 1,
      thumbnail: volume.coverThumbnail || volume.cover,
      title: `${volume.title} - Portada`,
    },
  ]

  const chapterStarts: Record<string, number> = {}
  const chapterRanges: ChapterRange[] = []
  const jumpCards: ChapterJumpCard[] = [
    {
      id: `${volume.id}-cover-card`,
      label: 'Portada',
      pageNumber: 1,
      subtitle: volume.title,
      thumbnail: volume.coverThumbnail || volume.cover,
    },
  ]

  for (const chapter of volume.chapters) {
    const startPage = pages.length + 1
    chapterStarts[chapter.id] = startPage

    jumpCards.push({
      chapterId: chapter.id,
      id: `${volume.id}-${chapter.id}-card`,
      label: chapter.title,
      pageNumber: startPage,
      subtitle: chapter.subtitle,
      thumbnail: chapter.pages[0]?.thumbnail ?? chapter.pages[0]?.image ?? volume.cover,
    })

    for (const page of chapter.pages) {
      pages.push({
        chapterId: chapter.id,
        id: page.id,
        image: page.image,
        pageNumber: pages.length + 1,
        thumbnail: page.thumbnail,
        title: `${chapter.title} - ${page.title}`,
      })
    }

    chapterRanges.push({
      chapter,
      chapterId: chapter.id,
      endPage: pages.length,
      startPage,
    })
  }

  return {
    chapterRanges,
    chapterStarts,
    jumpCards,
    pages,
  }
}

const volumeBook = computed(() => createVolumeBook(selectedVolume.value))

const activeBookRange = computed(() =>
  volumeBook.value.chapterRanges.find(
    (range) => currentBookPage.value >= range.startPage && currentBookPage.value <= range.endPage
  )
)

const activeBookChapter = computed(() => activeBookRange.value?.chapter)
const showingVolumeCover = computed(() => displayMode.value === 'spread' && currentBookPage.value === 1)

const displayChapter = computed(() => {
  if (displayMode.value === 'spread' && !showingVolumeCover.value) {
    return activeBookChapter.value ?? selectedChapter.value
  }

  return selectedChapter.value
})

const hasDiscretePageNavigation = computed(() => displayMode.value !== 'cascade')

const toolbarTotal = computed(() =>
  displayMode.value === 'spread'
    ? volumeBook.value.pages.length
    : displayMode.value === 'single'
      ? readingUnits.value.length
      : 0
)

const toolbarCurrent = computed(() => {
  if (!toolbarTotal.value) {
    return 0
  }

  return displayMode.value === 'spread' ? currentBookPage.value : currentUnitIndex.value + 1
})

const canGoBack = computed(() =>
  displayMode.value === 'spread'
    ? currentBookPage.value > 1
    : displayMode.value === 'single'
      ? currentUnitIndex.value > 0
      : false
)

const canGoForward = computed(() =>
  displayMode.value === 'spread'
    ? currentBookPage.value < volumeBook.value.pages.length
    : displayMode.value === 'single'
      ? currentUnitIndex.value < readingUnits.value.length - 1
      : false
)

const progressFill = computed(() => {
  if (!toolbarTotal.value) {
    return 0
  }

  return (toolbarCurrent.value / toolbarTotal.value) * 100
})

const readerContextLabel = computed(() => {
  if (!selectedVolume.value) {
    return ''
  }

  if (displayMode.value === 'spread') {
    if (showingVolumeCover.value) {
      return `${selectedVolume.value.title} - Portada del tomo`
    }

    return `${selectedVolume.value.title} - ${displayChapter.value?.title ?? 'Libro 3D'}`
  }

  return `${selectedVolume.value.title} - ${selectedChapter.value?.title ?? ''}`
})

const readerHeadline = computed(() => {
  if (displayMode.value === 'spread' && showingVolumeCover.value) {
    return selectedVolume.value?.era ?? 'Portada'
  }

  return displayChapter.value?.subtitle ?? ''
})

const readerSummary = computed(() => {
  if (displayMode.value === 'spread' && showingVolumeCover.value) {
    return selectedVolume.value?.summary ?? ''
  }

  return displayChapter.value?.summary ?? ''
})

const readerHint = computed(() =>
  displayMode.value === 'spread'
    ? 'Rueda, doble clic o pellizco para acercar el libro 3D. Arrastra mientras haya zoom.'
    : displayMode.value === 'cascade'
      ? 'Desplazate verticalmente para leer. Usa Ctrl + rueda, doble clic o pellizco para acercar. Con zoom, arrastra con mouse o mueve con el dedo.'
      : 'Pellizca o haz doble toque para acercar la pagina. Arrastra con un dedo cuando haya zoom.'
)

const statsPublishDate = computed(() => {
  if (displayMode.value === 'spread' && showingVolumeCover.value) {
    return selectedVolume.value?.publishDate ?? ''
  }

  if (displayMode.value === 'spread') {
    return displayChapter.value?.publishDate ?? selectedVolume.value?.publishDate ?? ''
  }

  return selectedChapter.value?.publishDate ?? ''
})

const statsPageCount = computed(() =>
  displayMode.value === 'spread' ? volumeBook.value.pages.length : readingUnits.value.length
)

const statsPageLabel = computed(() =>
  displayMode.value === 'spread' ? 'Paginas del tomo' : 'Paginas del capitulo'
)

const toggleDrawerLabel = computed(() =>
  displayMode.value === 'spread'
    ? thumbnailsOpen.value
      ? 'Caps'
      : 'Caps'
    : thumbnailsOpen.value
      ? 'Pags'
      : 'Pags'
)

const fullscreenLabel = computed(() =>
  isFullscreen.value ? ""/*'Salir de pantalla completa'*/ : ""/*'Pantalla completa'*/
)

const resetZoomLabel = computed(() =>
  displayMode.value === 'spread' ? /*'Restablecer zoom del libro'*/"" : /*'Restablecer zoom'*/""
)

const getFullscreenDocument = () =>
  document as Document & {
    msExitFullscreen?: () => Promise<void> | void
    msFullscreenElement?: Element | null
    webkitExitFullscreen?: () => Promise<void> | void
    webkitFullscreenElement?: Element | null
  }

const getFullscreenElement = () => {
  const fullscreenDocument = getFullscreenDocument()

  return (
    fullscreenDocument.fullscreenElement ??
    fullscreenDocument.webkitFullscreenElement ??
    fullscreenDocument.msFullscreenElement ??
    null
  )
}

const refreshReaderStage = (delays = [80, 180, 320, 480]) => {
  delays.forEach((delay) => {
    window.setTimeout(() => {
      spreadBookRef.value?.resize()
      singleBookRef.value?.refreshLayout()
      cascadeReaderRef.value?.refreshLayout()
      window.dispatchEvent(new Event('resize'))
    }, delay)
  })
}

const syncFullscreenState = () => {
  isFullscreen.value = Boolean(getFullscreenElement()) || fallbackFullscreen.value
  document.body.classList.toggle('reader-fullscreen-lock', isFullscreen.value)
}

const enterReaderFullscreen = async () => {
  const target = readerRootRef.value as
    | (HTMLElement & {
        msRequestFullscreen?: () => Promise<void> | void
        webkitRequestFullscreen?: () => Promise<void> | void
      })
    | null

  if (!target) {
    return
  }

  try {
    if (target.requestFullscreen) {
      await target.requestFullscreen()
    } else if (target.webkitRequestFullscreen) {
      await target.webkitRequestFullscreen()
    } else if (target.msRequestFullscreen) {
      await target.msRequestFullscreen()
    } else {
      fallbackFullscreen.value = true
    }
  } catch (error) {
    console.warn('No se pudo activar pantalla completa nativa. Se usara el modo inmersivo.', error)
    fallbackFullscreen.value = true
  }

  syncFullscreenState()
  refreshReaderStage([120, 240, 420, 620])
}

const exitReaderFullscreen = async () => {
  const fullscreenDocument = getFullscreenDocument()

  try {
    if (fullscreenDocument.fullscreenElement && fullscreenDocument.exitFullscreen) {
      await fullscreenDocument.exitFullscreen()
    } else if (fullscreenDocument.webkitFullscreenElement && fullscreenDocument.webkitExitFullscreen) {
      await fullscreenDocument.webkitExitFullscreen()
    } else if (fullscreenDocument.msFullscreenElement && fullscreenDocument.msExitFullscreen) {
      await fullscreenDocument.msExitFullscreen()
    }
  } catch (error) {
    console.warn('No se pudo cerrar la pantalla completa nativa.', error)
  }

  fallbackFullscreen.value = false
  syncFullscreenState()
  refreshReaderStage([120, 240, 420, 620])
}

const toggleReaderFullscreen = async () => {
  if (isFullscreen.value) {
    await exitReaderFullscreen()
    return
  }

  await enterReaderFullscreen()
}

const preloadAsset = (src?: string) => {
  if (!src || prefetchedAssets.has(src) || typeof Image === 'undefined') {
    return
  }

  const image = new Image()
  image.decoding = 'async'
  image.src = src
  prefetchedAssets.add(src)
}

const preloadSingleNeighbors = (index: number) => {
  for (const offset of [-1, 1, 2]) {
    const page = readingUnits.value[index + offset]?.full
    preloadAsset(page?.thumbnail)
    preloadAsset(page?.image)
  }
}

const preloadSpreadNeighbors = (pageNumber: number) => {
  for (const offset of [1, 2]) {
    const page = volumeBook.value.pages[pageNumber - 1 + offset]
    preloadAsset(page?.thumbnail)
    preloadAsset(page?.image)
  }
}

const goToUnit = (index: number) => {
  if (index < 0 || index >= readingUnits.value.length) {
    return
  }

  currentUnitIndex.value = index
}

const goToBookPage = (page: number) => {
  if (page < 1 || page > volumeBook.value.pages.length) {
    return
  }

  currentBookPage.value = page
  spreadBookRef.value?.goToPage(page)
}

const goForward = () => {
  if (displayMode.value === 'spread') {
    spreadBookRef.value?.prev()
    return
  }

  if (displayMode.value === 'cascade') {
    return
  }

  goToUnit(currentUnitIndex.value + 1)
}

const goBack = () => {
  if (displayMode.value === 'spread') {
    spreadBookRef.value?.next()
    return
  }

  if (displayMode.value === 'cascade') {
    return
  }

  goToUnit(currentUnitIndex.value - 1)
}

const resetReaderZoom = () => {
  if (displayMode.value === 'spread') {
    spreadBookRef.value?.resetZoom()
    return
  }

  if (displayMode.value === 'cascade') {
    cascadeReaderRef.value?.resetZoom()
    return
  }

  singleBookRef.value?.resetZoom()
}

const handleThumbDrawerWheel = (event: WheelEvent) => {
  const scroller = event.currentTarget as HTMLElement | null

  if (!scroller) {
    return
  }

  const delta =
    Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY

  if (!delta) {
    return
  }

  const deltaMultiplier =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 28
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? scroller.clientWidth
        : 1

  event.preventDefault()
  scroller.scrollLeft += delta * deltaMultiplier
}

const handlePointerDownOutsideDrawer = (event: PointerEvent) => {
  if (!thumbnailsOpen.value) {
    return
  }

  const target = event.target

  if (!(target instanceof Node)) {
    return
  }

  if (thumbDrawerRef.value?.contains(target) || drawerToggleRef.value?.contains(target)) {
    return
  }

  const clickedViewportContent = viewportContentRef.value?.contains(target) ?? false

  thumbnailsOpen.value = false

  if (!clickedViewportContent) {
    return
  }

  swallowViewportClickOnce.value = true
  event.preventDefault()
  event.stopPropagation()
  event.stopImmediatePropagation()
}

const handleClickAfterDrawerDismiss = (event: MouseEvent) => {
  if (!swallowViewportClickOnce.value) {
    return
  }

  swallowViewportClickOnce.value = false

  const target = event.target

  if (!(target instanceof Node)) {
    return
  }

  if (!(viewportContentRef.value?.contains(target) ?? false)) {
    return
  }

  event.preventDefault()
  event.stopPropagation()
  event.stopImmediatePropagation()
}

const jumpToChapter = (chapterId: string) => {
  selectedChapterId.value = chapterId
}

const isActiveJumpCard = (card: ChapterJumpCard) => {
  if (!card.chapterId) {
    return currentBookPage.value === 1
  }

  return displayChapter.value?.id === card.chapterId && currentBookPage.value !== 1
}

const handleBookPageChange = (page: number) => {
  currentBookPage.value = page

  const range = volumeBook.value.chapterRanges.find(
    (item) => page >= item.startPage && page <= item.endPage
  )

  if (!range || range.chapterId === selectedChapterId.value) {
    return
  }

  if (range.chapter.viewer?.hideInReaderSelectors) {
    return
  }

  syncingChapterFromBook.value = true
  selectedChapterId.value = range.chapterId

  window.setTimeout(() => {
    syncingChapterFromBook.value = false
  }, 0)
}

watch(selectedVolume, (volume) => {
  selectedChapterId.value = getDefaultChapterId(volume)
  currentUnitIndex.value = 0
  currentBookPage.value = 1
})

watch(selectedChapter, (chapter) => {
  currentUnitIndex.value = 0

  if (displayMode.value !== 'spread' || !chapter || syncingChapterFromBook.value) {
    return
  }

  const targetPage = volumeBook.value.chapterStarts[chapter.id] ?? 1

  if (targetPage !== currentBookPage.value) {
    goToBookPage(targetPage)
  }
})

watch(displayMode, (mode) => {
  currentUnitIndex.value = 0

  if (mode === 'spread') {
    currentBookPage.value = volumeBook.value.chapterStarts[selectedChapterId.value] ?? 1
    window.setTimeout(() => {
      spreadBookRef.value?.resize()
    }, 60)
    return
  }

  if (mode === 'cascade') {
    thumbnailsOpen.value = false
  }

  window.setTimeout(() => {
    if (mode === 'cascade') {
      cascadeReaderRef.value?.refreshLayout()
      return
    }

    singleBookRef.value?.refreshLayout()
  }, 60)
})

watch(thumbnailsOpen, () => {
  window.setTimeout(() => {
    spreadBookRef.value?.resize()
    cascadeReaderRef.value?.refreshLayout()
  }, 60)
})

watch(
  () => [displayMode.value, currentUnitIndex.value] as const,
  ([mode, unitIndex]) => {
    if (mode !== 'single') {
      return
    }

    preloadSingleNeighbors(unitIndex)
  },
  { immediate: true }
)

watch(
  () => [displayMode.value, currentBookPage.value] as const,
  ([mode, pageNumber]) => {
    if (mode !== 'spread') {
      return
    }

    preloadSpreadNeighbors(pageNumber)
  },
  { immediate: true }
)

watch(
  () => props.initialSelection,
  (selection) => {
    if (selection?.volumeId) {
      selectedVolumeId.value = selection.volumeId
    }

    if (selection?.chapterId) {
      selectedChapterId.value = selection.chapterId
    }
  },
  { deep: true }
)

const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && fallbackFullscreen.value) {
    fallbackFullscreen.value = false
    syncFullscreenState()
    refreshReaderStage([80, 180, 320, 480])
    return
  }

  if (displayMode.value === 'cascade') {
    return
  }

  if (event.key === 'ArrowLeft') {
    goForward()
  }

  if (event.key === 'ArrowRight') {
    goBack()
  }
}

const handleFullscreenChange = () => {
  if (!getFullscreenElement()) {
    fallbackFullscreen.value = false
  }

  syncFullscreenState()
  refreshReaderStage([80, 180, 320, 480])
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  document.addEventListener('pointerdown', handlePointerDownOutsideDrawer, true)
  document.addEventListener('click', handleClickAfterDrawerDismiss, true)
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  document.addEventListener('webkitfullscreenchange', handleFullscreenChange as EventListener)
  document.addEventListener('msfullscreenchange', handleFullscreenChange as EventListener)
  syncFullscreenState()
})

onBeforeUnmount(() => {
  const fullscreenDocument = getFullscreenDocument()
  const fullscreenElement = getFullscreenElement()

  window.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('pointerdown', handlePointerDownOutsideDrawer, true)
  document.removeEventListener('click', handleClickAfterDrawerDismiss, true)
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  document.removeEventListener('webkitfullscreenchange', handleFullscreenChange as EventListener)
  document.removeEventListener('msfullscreenchange', handleFullscreenChange as EventListener)
  fallbackFullscreen.value = false
  document.body.classList.remove('reader-fullscreen-lock')

  if (fullscreenElement && fullscreenElement === readerRootRef.value) {
    void fullscreenDocument.exitFullscreen?.()
    void fullscreenDocument.webkitExitFullscreen?.()
    void fullscreenDocument.msExitFullscreen?.()
  }
})
</script>

<template>
  <section
    ref="readerRootRef"
    class="reader-view"
    :class="{ 'reader-view--fullscreen': isFullscreen }"
  >
    <!-- Left Reader Control Sidebar -->
    <aside class="reader-view__sidebar">
      <!-- Back Button -->
      <div class="reader-panel reader-panel--nav">
        <button type="button" class="btn-ghost reader-back-btn" @click="emit('backToLibrary')">
          <i class="bi bi-arrow-left"></i>
          <span>VOLVER A LA BIBLIOTECA</span>
        </button>
      </div>

      <!-- Current Chapter Context -->
      <div class="reader-panel reader-panel--info">
        <div class="reader-panel__badge-row">
          <span class="view-label">{{ readerContextLabel }}</span>
          <span class="reader-panel__status-pill">LEYENDO</span>
        </div>
        <h3 class="reader-panel__title">{{ readerHeadline }}</h3>
        <p class="reader-panel__summary">{{ readerSummary }}</p>
        <div class="reader-gesture-hint">
          <i class="bi bi-keyboard"></i>
          <span>{{ readerHint }}</span>
        </div>
      </div>

      <!-- Controls & Mode Selector -->
      <div class="reader-panel reader-panel--controls">
        <div class="reader-control-group">
          <label class="reader-field">
            <span class="reader-field__label">TOMO ACTIVO</span>
            <div class="reader-field__select-wrap">
              <select v-model="selectedVolumeId" class="reader-select">
                <option v-for="volume in project.volumes" :key="volume.id" :value="volume.id">
                  {{ volume.title }} — {{ volume.era }}
                </option>
              </select>
              <i class="bi bi-chevron-down reader-field__arrow"></i>
            </div>
          </label>

          <label class="reader-field">
            <span class="reader-field__label">CAPÍTULO</span>
            <div class="reader-field__select-wrap">
              <select v-model="selectedChapterId" class="reader-select">
                <option
                  v-for="chapter in selectableChapters"
                  :key="chapter.id"
                  :value="chapter.id"
                >
                  {{ chapter.title }}: {{ chapter.subtitle }}
                </option>
              </select>
              <i class="bi bi-chevron-down reader-field__arrow"></i>
            </div>
          </label>
        </div>

        <!-- Mode segmented switcher -->
        <div class="reader-mode-selector">
          <span class="reader-field__label">MODO DE VISUALIZACIÓN</span>
          <div class="reader-mode-tabs">
            <button
              type="button"
              class="reader-mode-tab"
              :class="{ 'reader-mode-tab--active': displayMode === 'single' }"
              @click="displayMode = 'single'"
            >
              <i class="bi bi-file-earmark"></i>
              <span>1 Pág</span>
            </button>
            <button
              type="button"
              class="reader-mode-tab"
              :class="{ 'reader-mode-tab--active': displayMode === 'spread' }"
              @click="displayMode = 'spread'"
            >
              <i class="bi bi-book-half"></i>
              <span>Libro 3D</span>
            </button>
            <button
              type="button"
              class="reader-mode-tab"
              :class="{ 'reader-mode-tab--active': displayMode === 'cascade' }"
              @click="displayMode = 'cascade'"
            >
              <i class="bi bi-distribute-vertical"></i>
              <span>Cascada</span>
            </button>
          </div>
        </div>

        <!-- Telemetry Stats -->
        <div class="reader-stats">
          <article class="reader-stats__tile">
            <span class="reader-stats__label">PUBLICACIÓN</span>
            <strong class="reader-stats__value">{{ statsPublishDate }}</strong>
          </article>
          <article class="reader-stats__tile">
            <span class="reader-stats__label">{{ statsPageLabel }}</span>
            <strong class="reader-stats__value">{{ statsPageCount }}</strong>
          </article>
        </div>
      </div>
    </aside>

    <!-- Reader Stage Area -->
    <div class="reader-view__stage">
      <div class="reader-viewport-shell">
        <!-- Main Book Viewport Content -->
        <div ref="viewportContentRef" class="reader-viewport-content">
          <ImmersiveBook
            v-if="displayMode === 'single'"
            ref="singleBookRef"
            :unit="currentUnit"
            :unit-index="currentUnitIndex"
            :unit-count="readingUnits.length"
            mode="single"
            :overlay-open="thumbnailsOpen"
          />

          <CascadeReader
            v-else-if="displayMode === 'cascade'"
            ref="cascadeReaderRef"
            :pages="cascadePages"
          />

          <DearFlipBook
            v-else
            ref="spreadBookRef"
            :book-id="selectedVolume?.id ?? 'reader-volume'"
            :title="selectedVolume?.title ?? project.title"
            :pages="volumeBook.pages"
            :initial-page="currentBookPage"
            :overlay-open="thumbnailsOpen"
            @page-change="handleBookPageChange"
          />
        </div>

        <!-- Floating HUD Viewport Controls -->
        <div class="reader-viewport-controls">
          <!-- Top Right Controls (Zoom, Fullscreen) -->
          <div class="reader-hud-top-right">
            <button
              type="button"
              class="reader-hud-btn"
              title="Restablecer nivel de zoom"
              @click="resetReaderZoom"
            >
              <i class="bi bi-aspect-ratio"></i>
              <span>{{ resetZoomLabel }}</span>
            </button>

            <button
              type="button"
              class="reader-hud-btn"
              :title="isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'"
              @click="toggleReaderFullscreen"
            >
              <i class="bi" :class="isFullscreen ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen'"></i>
              <span>{{ fullscreenLabel }}</span>
            </button>
          </div>

          <!-- Bottom Left: Page Counter & Progress Track -->
          <div v-if="hasDiscretePageNavigation" class="reader-hud-counter">
            <div class="reader-hud-counter__info">
              <span class="reader-hud-counter__lbl">PÁGINA</span>
              <strong class="reader-hud-counter__num">{{ toolbarCurrent }} / {{ toolbarTotal }}</strong>
            </div>
            <div class="reader-hud-counter__track">
              <div class="reader-hud-counter__fill" :style="{ width: `${progressFill}%` }"></div>
            </div>
          </div>

          <!-- Bottom Right: Drawer Toggle -->
          <button
            v-if="hasDiscretePageNavigation"
            ref="drawerToggleRef"
            type="button"
            class="reader-hud-btn reader-hud-drawer-toggle"
            :title="thumbnailsOpen ? 'Ocultar miniaturas' : 'Mostrar miniaturas'"
            @click="thumbnailsOpen = !thumbnailsOpen"
          >
            <i class="bi" :class="thumbnailsOpen ? 'bi-chevron-down' : 'bi-grid-3x2-gap'"></i>
            <span>{{ toggleDrawerLabel }}</span>
          </button>

          <!-- Side Navigation Arrows (RTL aware) -->
          <button
            v-if="hasDiscretePageNavigation"
            type="button"
            class="reader-nav-arrow reader-nav-arrow--left"
            :disabled="!canGoForward"
            title="Avanzar (Siguiente página en RTL)"
            @click="goForward"
          >
            <i class="bi bi-chevron-left"></i>
          </button>

          <button
            v-if="hasDiscretePageNavigation"
            type="button"
            class="reader-nav-arrow reader-nav-arrow--right"
            :disabled="!canGoBack"
            title="Retroceder (Página anterior en RTL)"
            @click="goBack"
          >
            <i class="bi bi-chevron-right"></i>
          </button>
        </div>

        <!-- Bottom Thumbnails Drawer -->
        <transition v-if="hasDiscretePageNavigation" name="thumb-drawer">
          <div v-show="thumbnailsOpen" ref="thumbDrawerRef" class="thumb-drawer">
            <div class="thumb-drawer__header">
              <span class="thumb-drawer__label">
                <i class="bi bi-images"></i>
                ÍNDICE VISUAL DE PÁGINAS
              </span>
              <button
                type="button"
                class="thumb-drawer__close-btn"
                title="Cerrar índice de miniaturas"
                @click="thumbnailsOpen = false"
              >
                <i class="bi bi-x-lg"></i>
              </button>
            </div>

            <!-- Single Mode Unit Strip -->
            <div v-if="displayMode !== 'spread'" class="thumb-drawer__grid" @wheel="handleThumbDrawerWheel">
              <button
                v-for="(unit, index) in readingUnits"
                :key="unit.id"
                type="button"
                class="thumb-card"
                :class="{ 'thumb-card--active': index === currentUnitIndex }"
                @click="goToUnit(index)"
              >
                <div class="thumb-card__frame">
                  <img
                    v-if="unit.full"
                    :src="unit.full.thumbnail"
                    :alt="unit.full.title"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <span class="thumb-card__number">{{ index + 1 }}</span>
              </button>
            </div>

            <!-- Spread Mode Chapter/Page Jump Cards -->
            <div
              v-else
              class="thumb-drawer__grid thumb-drawer__grid--chapters"
              @wheel="handleThumbDrawerWheel"
            >
              <button
                v-for="card in volumeBook.jumpCards"
                :key="card.id"
                type="button"
                class="thumb-card thumb-card--chapter"
                :class="{ 'thumb-card--active': isActiveJumpCard(card) }"
                @click="card.chapterId ? jumpToChapter(card.chapterId) : goToBookPage(card.pageNumber)"
              >
                <div class="thumb-card__frame">
                  <img
                    :src="card.thumbnail"
                    :alt="card.label"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div class="thumb-card__info">
                  <strong class="thumb-card__title">{{ card.label }}</strong>
                  <small class="thumb-card__sub">{{ card.subtitle }}</small>
                </div>
              </button>
            </div>
          </div>
        </transition>
      </div>
    </div>
  </section>
</template>
