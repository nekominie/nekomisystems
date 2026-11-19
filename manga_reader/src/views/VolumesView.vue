<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ensureDearFlipPreviewStyles } from '../lib/dearflip'
import type { MangaProject, ReaderChapter, ReaderVolume } from '../types/manga'

const props = defineProps<{
  project: MangaProject
}>()

const emit = defineEmits<{
  openReader: [payload: { volumeId: string; chapterId: string }]
}>()

const expandedVolumeId = ref<string>(props.project.volumes[0]?.id ?? '')

const getPreviewImage = (volume: ReaderVolume) => volume.coverThumbnail || volume.cover
const getLaunchChapter = (volume: ReaderVolume) =>
  volume.chapters.find((chapter) => !chapter.viewer?.hideInReaderSelectors) ?? volume.chapters[0]

onMounted(() => {
  void ensureDearFlipPreviewStyles().catch((error) => {
    console.warn('No se pudieron cargar los estilos de previsualizacion de DearFlip.', error)
  })
})

const openVolume = (volume: ReaderVolume) => {
  const launchChapter = getLaunchChapter(volume)
  if (!launchChapter) return
  emit('openReader', { volumeId: volume.id, chapterId: launchChapter.id })
}

const openSpecificChapter = (volumeId: string, chapterId: string) => {
  emit('openReader', { volumeId, chapterId })
}

const isVisibleChapter = (chapter: ReaderChapter) => !chapter.viewer?.hideInReaderSelectors
</script>

<template>
  <section class="view view--volumes">
    <!-- Header -->
    <div class="view-header">
      <div class="view-header__title-box">
        <div class="view-label-group">
          <span class="view-label">BIBLIOTECA</span>
          <span class="view-header__badge">{{ project.volumes.length }} TOMO DISPONIBLE</span>
        </div>
        <h2 class="view-header__heading">Estantería de Tomos & Capítulos</h2>
      </div>
      <p class="view-header__subtext">
        Selecciona un tomo para abrir la experiencia de lectura 3D completa o escoge directamente un capítulo específico para leerlo al instante.
      </p>
    </div>

    <!-- Notice Bar -->
    <div class="volume-notice">
      <div class="volume-notice__icon">
        <i class="bi bi-info-circle-fill"></i>
      </div>
      <div class="volume-notice__content">
        <strong>Modos de lectura disponibles:</strong>
        <span>Libro 3D con volteo de página realista, lectura tradicional individual y modo Cascada Webtoon con zoom dinámico.</span>
      </div>
    </div>

    <!-- Volume Grid -->
    <div class="volume-list">
      <article
        v-for="volume in project.volumes"
        :key="volume.id"
        class="volume-entry"
      >
        <!-- Left: Book Cover & Quick Action -->
        <div class="volume-entry__cover-column">
          <div
            class="volume-entry__cover-card"
            role="button"
            tabindex="0"
            :aria-label="`Abrir ${volume.title}`"
            @click="openVolume(volume)"
            @keydown.enter="openVolume(volume)"
          >
            <div class="volume-entry__spine-line"></div>
            <img
              :src="getPreviewImage(volume)"
              :alt="volume.title"
              class="volume-entry__cover-image"
            />
            <div class="volume-entry__cover-overlay">
              <span class="volume-entry__read-badge">
                <i class="bi bi-book-half"></i>
                LEER TOMO
              </span>
            </div>
            <div class="volume-entry__era-tag">{{ volume.era }}</div>
          </div>
        </div>

        <!-- Right: Info, Synopsis & Chapter Direct Selector -->
        <div class="volume-entry__info-column">
          <div class="volume-entry__header">
            <div class="volume-entry__titles">
              <span class="volume-entry__era">{{ volume.era }}</span>
              <h3 class="volume-entry__title">{{ volume.title }}</h3>
            </div>
            <div class="volume-entry__stats-row">
              <span class="stat-badge">
                <i class="bi bi-file-earmark-text"></i>
                {{ volume.chapters.length }} Capítulos
              </span>
              <span class="stat-badge">
                <i class="bi bi-calendar3"></i>
                {{ volume.publishDate }}
              </span>
            </div>
          </div>

          <p class="volume-entry__summary">{{ volume.summary }}</p>

          <!-- Direct Chapters Selector -->
          <div class="volume-entry__chapters-section">
            <div class="volume-entry__chapters-header">
              <span class="view-label">SELECCIONAR CAPÍTULO</span>
              <small class="volume-entry__chapters-count">{{ volume.chapters.length }} partes</small>
            </div>

            <div class="volume-entry__chapter-pills">
              <button
                v-for="(chapter, cIdx) in volume.chapters"
                :key="chapter.id"
                type="button"
                class="chapter-pill"
                :class="{ 'chapter-pill--highlight': cIdx === volume.chapters.length - 1 }"
                @click="openSpecificChapter(volume.id, chapter.id)"
              >
                <span class="chapter-pill__index">0{{ cIdx }}</span>
                <div class="chapter-pill__info">
                  <strong class="chapter-pill__title">{{ chapter.title }}</strong>
                  <span class="chapter-pill__sub">{{ chapter.subtitle }}</span>
                </div>
                <i class="bi bi-chevron-right chapter-pill__icon"></i>
              </button>
            </div>
          </div>

          <!-- Primary CTA Button -->
          <div class="volume-entry__actions">
            <button
              type="button"
              class="btn-primary volume-entry__launch-btn"
              @click="openVolume(volume)"
            >
              <i class="bi bi-book"></i>
              <span>ABRIR DESDE EL COMIENZO</span>
              <i class="bi bi-arrow-right"></i>
            </button>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>
