<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { LoreEntry, MangaProject } from '../types/manga'

const props = defineProps<{
  project: MangaProject
}>()

const spoilerOpenState = reactive<Record<string, boolean>>({})
const activeFilter = ref<'all' | 'lore' | 'notes'>('all')

const hasVisibleSpoiler = (entry: LoreEntry) => Boolean(entry.spoiler && !entry.spoiler.hidden)

const isSpoilerOpen = (entry: LoreEntry) => {
  if (!hasVisibleSpoiler(entry)) {
    return false
  }

  if (entry.id in spoilerOpenState) {
    return spoilerOpenState[entry.id]
  }

  return !entry.spoiler?.hiddenByDefault
}

const toggleSpoiler = (entry: LoreEntry) => {
  if (!hasVisibleSpoiler(entry)) {
    return
  }

  spoilerOpenState[entry.id] = !isSpoilerOpen(entry)
}

const showLore = computed(() => activeFilter.value === 'all' || activeFilter.value === 'lore')
const showNotes = computed(() => activeFilter.value === 'all' || activeFilter.value === 'notes')
</script>

<template>
  <section class="view view--lore">
    <!-- Header -->
    <div class="view-header">
      <div class="view-header__title-box">
        <div class="view-label-group">
          <span class="view-label">ARCHIVO EXPANDIDO</span>
          <span class="view-header__badge">DOCUMENTACIÓN & WORLD BUILDING</span>
        </div>
        <h2 class="view-header__heading">Lore, Reglas del Mundo & Notas del Autor</h2>
      </div>
      <p class="view-header__subtext">
        Dossier clasificado sobre la física espiritual de los manipuladores de partículas, las corporaciones secretas y anotaciones de producción.
      </p>
    </div>

    <!-- Filter chips -->
    <div class="lore-controls">
      <div class="character-controls__filters">
        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': activeFilter === 'all' }"
          @click="activeFilter = 'all'"
        >
          <span>TODO EL ARCHIVO</span>
        </button>

        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': activeFilter === 'lore' }"
          @click="activeFilter = 'lore'"
        >
          <i class="bi bi-journal-text"></i>
          <span>EXPEDIENTES DEL MUNDO</span>
        </button>

        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': activeFilter === 'notes' }"
          @click="activeFilter = 'notes'"
        >
          <i class="bi bi-lightbulb"></i>
          <span>NOTAS & CURIOSIDADES</span>
        </button>
      </div>
    </div>

    <!-- Lore Entries Grid -->
    <div v-if="showLore" class="lore-section">
      <div class="lore-section__title">
        <i class="bi bi-diagram-3"></i>
        <span>EXPEDIENTES DEL SISTEMA & REGLAS</span>
      </div>

      <div class="lore-grid">
        <article
          v-for="(entry, index) in project.loreEntries"
          :key="entry.id"
          class="lore-card"
          :style="{ '--accent': entry.accent || '#ff2a55' }"
        >
          <div class="lore-card__top">
            <span class="lore-card__code">DOC-LORE-0{{ index + 1 }}</span>
            <span class="lore-card__summary-tag">{{ entry.summary }}</span>
          </div>

          <h3 class="lore-card__title">{{ entry.title }}</h3>
          <p class="lore-card__detail">{{ entry.detail }}</p>

          <!-- Confidential Spoiler Module -->
          <div
            v-if="hasVisibleSpoiler(entry)"
            class="lore-card__spoiler"
            :class="{ 'lore-card__spoiler--open': isSpoilerOpen(entry) }"
          >
            <button
              type="button"
              class="lore-card__spoiler-toggle"
              @click="toggleSpoiler(entry)"
            >
              <div class="lore-card__spoiler-header">
                <i class="bi" :class="isSpoilerOpen(entry) ? 'bi-unlock-fill' : 'bi-lock-fill'"></i>
                <span>{{ entry.spoiler?.title ?? 'INFORMACIÓN CLASIFICADA' }}</span>
              </div>
              <strong class="lore-card__spoiler-action">
                {{
                  isSpoilerOpen(entry)
                    ? entry.spoiler?.hideLabel ?? 'Ocultar datos clasificados'
                    : entry.spoiler?.revealLabel ?? 'Desclasificar spoiler'
                }}
              </strong>
            </button>

            <transition name="lore-spoiler">
              <div v-if="isSpoilerOpen(entry)" class="lore-card__spoiler-body">
                <div class="lore-card__spoiler-banner">
                  <i class="bi bi-exclamation-triangle-fill"></i>
                  <span>DATOS DE REVELACIÓN TEMPRANA // NIVEL 3</span>
                </div>
                <p>{{ entry.spoiler?.detail }}</p>
              </div>
            </transition>
          </div>
        </article>
      </div>
    </div>

    <!-- Archive & Production Notes -->
    <div v-if="showNotes" class="archive-section">
      <div class="lore-section__title">
        <i class="bi bi-journal-code"></i>
        <span>NOTAS DE PRODUCCIÓN & CURIOSIDADES TÉCNICAS</span>
      </div>

      <div class="archive-grid">
        <article
          v-for="note in project.archiveNotes"
          :key="note.id"
          class="archive-card"
        >
          <div class="archive-card__top">
            <span class="archive-card__tag">{{ note.label }}</span>
            <i class="bi bi-terminal"></i>
          </div>
          <h3 class="archive-card__title">{{ note.title }}</h3>
          <p class="archive-card__body">{{ note.body }}</p>
        </article>
      </div>
    </div>
  </section>
</template>
