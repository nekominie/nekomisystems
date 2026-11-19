<script setup lang="ts">
import type { AppView, MangaProject } from '../types/manga'

const props = defineProps<{
  project: MangaProject
}>()

const emit = defineEmits<{
  navigate: [route: AppView]
  openReader: [payload: { volumeId: string; chapterId: string }]
}>()

const startReading = () => {
  const firstVolume = props.project.volumes[0]
  if (!firstVolume) return

  // Find cap1 or first non-hidden chapter
  const targetChapter =
    firstVolume.chapters.find((ch) => ch.id === 'cap1') ??
    firstVolume.chapters.find((ch) => !ch.viewer?.hideInReaderSelectors) ??
    firstVolume.chapters[0]

  if (targetChapter) {
    emit('openReader', { volumeId: firstVolume.id, chapterId: targetChapter.id })
  } else {
    emit('navigate', 'volumes')
  }
}
</script>

<template>
  <section class="view view--overview">
    <!-- Hero Banner Section -->
    <div class="hero-card">
      <div class="hero-card__copy">
        <div class="hero-card__meta-bar">
          <span class="view-label">ARCHIVO OFICIAL</span>
          <span class="hero-card__status-tag">
            <span class="hero-card__status-dot"></span>
            ACTIVO
          </span>
          <span class="hero-card__edition">EDICIÓN DIGITAL WEB</span>
        </div>

        <div class="hero-card__title-group">
          <div class="hero-card__kanji-bg" aria-hidden="true">地獄の刀</div>
          <h2 class="hero-card__title">{{ project.title }}</h2>
          <div class="hero-card__sub-title">{{ project.subtitle }}</div>
        </div>

        <div class="hero-card__author-strip">
          <i class="bi bi-vector-pen"></i>
          <span>{{ project.experienceLabel }}</span>
        </div>

        <p class="hero-card__subtitle">{{ project.shortPitch }}</p>

        <div class="tag-row">
          <span v-for="tag in project.tags" :key="tag" class="tag-pill">
            <i class="bi bi-hash"></i>{{ tag }}
          </span>
        </div>

        <div class="hero-card__actions">
          <button type="button" class="btn-primary" @click="startReading">
            <i class="bi bi-book-half"></i>
            <span>COMENZAR A LEER</span>
          </button>

          <button type="button" class="btn-secondary" @click="emit('navigate', 'volumes')">
            <i class="bi bi-collection"></i>
            <span>VER TOMOS</span>
          </button>

          <button type="button" class="btn-ghost" @click="emit('navigate', 'characters')">
            <i class="bi bi-people"></i>
            <span>PERSONAJES</span>
          </button>
        </div>
      </div>

      <div class="hero-card__cover-column">
        <div class="hero-card__cover-frame" @click="startReading" title="Click para comenzar a leer">
          <div class="hero-card__corner-accent hero-card__corner-accent--tl"></div>
          <div class="hero-card__corner-accent hero-card__corner-accent--br"></div>
          <div class="hero-card__cover-tag">TOMO 01 // PRINCIPAL</div>
          <img :src="project.cover" :alt="project.title" class="hero-card__cover-img" />
          <div class="hero-card__cover-overlay">
            <span class="hero-card__cover-cue">
              <i class="bi bi-arrow-up-right-circle"></i>
              ABRIR LECTOR
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Spotlight Telemetry Deck -->
    <div class="stat-deck">
      <article v-for="fact in project.spotlight" :key="fact.label" class="stat-tile">
        <div class="stat-tile__header">
          <span class="stat-tile__label">{{ fact.label }}</span>
          <i class="bi bi-cpu stat-tile__icon"></i>
        </div>
        <strong class="stat-tile__value">{{ fact.value }}</strong>
      </article>

      <article class="stat-tile stat-tile--accent">
        <div class="stat-tile__header">
          <span class="stat-tile__label">ESTADO DE EMISIÓN</span>
          <i class="bi bi-broadcast stat-tile__icon"></i>
        </div>
        <strong class="stat-tile__value">{{ project.status }}</strong>
      </article>
    </div>

    <!-- Narrative Pillars / Moments -->
    <div class="overview-section-header">
      <div class="overview-section-header__title">
        <span class="view-label">PROPUESTA DE LECTURA</span>
        <h3>PILARES DEL SISTEMA</h3>
      </div>
      <p class="overview-section-header__desc">
        Diseñado bajo una filosofía de inmersión total, combinando formato japonés tradicional con interactividad moderna.
      </p>
    </div>

    <div class="moment-grid">
      <article v-for="(moment, idx) in project.overviewMoments" :key="moment.id" class="moment-card">
        <div class="moment-card__top">
          <span class="moment-card__num">0{{ idx + 1 }}</span>
          <span class="moment-card__tag">{{ moment.label }}</span>
        </div>
        <h3 class="moment-card__title">{{ moment.title }}</h3>
        <p class="moment-card__body">{{ moment.body }}</p>
        <div class="moment-card__bottom-line"></div>
      </article>
    </div>
  </section>
</template>
