<script setup lang="ts">
import type { AppView, MangaProject } from '../../types/manga'

const props = defineProps<{
  project: MangaProject
  currentRoute: AppView
}>()

const emit = defineEmits<{
  navigate: [route: AppView]
  openReader: [payload: { volumeId: string; chapterId: string }]
}>()

const navIndex = (index: number) => `0${index + 1}`

const handleQuickRead = () => {
  const firstVolume = props.project.volumes[0]
  if (!firstVolume) return

  const firstValidChapter =
    firstVolume.chapters.find((ch) => !ch.viewer?.hideInReaderSelectors) ?? firstVolume.chapters[0]

  if (firstValidChapter) {
    emit('openReader', { volumeId: firstVolume.id, chapterId: firstValidChapter.id })
  } else {
    emit('navigate', 'volumes')
  }
}
</script>

<template>
  <aside class="atlas-nav" aria-label="Navegación principal">
    <!-- Brand / Header -->
    <div class="atlas-nav__brand">
      <div class="atlas-nav__logo-wrapper">
        <img :src="project.logo" :alt="project.title" class="atlas-nav__logo" />
        <span class="atlas-nav__badge">OFFICIAL ARCHIVE</span>
      </div>

      <div class="atlas-nav__titles">
        <h1 class="atlas-nav__title">{{ project.title }}</h1>
        <div class="atlas-nav__subtitle-row">
          <span class="atlas-nav__kanji">地獄の刀</span>
          <span class="atlas-nav__romaji">{{ project.subtitle }}</span>
        </div>
        <p class="atlas-nav__author">
          <span class="atlas-nav__author-tag">AUTOR</span>
          David A. Zepeda <span class="atlas-nav__author-alias">"nekominie"</span>
        </p>
      </div>
    </div>

    <!-- Quick action CTA -->
    <div class="atlas-nav__cta-box">
      <button
        type="button"
        class="atlas-nav__cta-btn"
        @click="handleQuickRead"
      >
        <span class="atlas-nav__cta-glow"></span>
        <i class="bi bi-book-half"></i>
        <span>LEER AHORA</span>
        <i class="bi bi-arrow-right"></i>
      </button>
    </div>

    <!-- Navigation Menu -->
    <nav class="atlas-nav__menu">
      <div class="atlas-nav__section-title">SECCIONES</div>
      <button
        v-for="(item, idx) in project.nav"
        :key="item.id"
        type="button"
        class="atlas-nav__link"
        :class="{ 'atlas-nav__link--active': item.id === currentRoute }"
        @click="emit('navigate', item.id)"
      >
        <span class="atlas-nav__link-idx">{{ navIndex(idx) }}</span>
        <i :class="item.icon" class="atlas-nav__link-icon"></i>
        <div class="atlas-nav__link-content">
          <span class="atlas-nav__link-label">{{ item.label }}</span>
          <small class="atlas-nav__link-caption">{{ item.caption }}</small>
        </div>
        <i class="bi bi-chevron-right atlas-nav__link-chevron"></i>
      </button>
    </nav>

    <!-- Meta / Telemetry Footer -->
    <div class="atlas-nav__meta">
      <div class="atlas-nav__status-pill">
        <span class="atlas-nav__status-dot"></span>
        <span class="atlas-nav__status-text">{{ project.status }}</span>
      </div>
      <div class="atlas-nav__specs">
        <span>A.S.P.E. SYSTEM v2.4</span>
        <span class="atlas-nav__specs-sep">•</span>
        <span>RTL / 3D READER</span>
      </div>
    </div>
  </aside>
</template>
