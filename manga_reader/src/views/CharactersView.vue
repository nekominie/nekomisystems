<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CharacterProfile, MangaProject } from '../types/manga'

const props = defineProps<{
  project: MangaProject
}>()

const activeId = ref(props.project.characters[0]?.id ?? '')
const searchQuery = ref('')
const selectedCategory = ref<'all' | 'protagonist' | 'aspe' | 'underworld' | 'civilian'>('all')

const activeCharacter = computed(
  () => props.project.characters.find((character) => character.id === activeId.value) ?? props.project.characters[0]
)

// Helper to categorize characters
const getCharacterCategory = (char: CharacterProfile): 'protagonist' | 'aspe' | 'underworld' | 'civilian' => {
  const role = (char.role || '').toLowerCase()
  const name = (char.fullName || char.displayName || '').toLowerCase()

  if (role.includes('protagonista') || name.includes('hana') || role.includes('amiga de hana') || role.includes('hermano menor')) {
    return 'protagonist'
  }
  if (role.includes('a.s.p.e') || role.includes('vigilancia') || role.includes('inteligencía') || role.includes('secretaria')) {
    return 'aspe'
  }
  if (role.includes('demonio') || role.includes('mafia') || role.includes('mercenario') || role.includes('jefe') || role.includes('ack')) {
    return 'underworld'
  }
  return 'civilian'
}

const filteredCharacters = computed(() => {
  return props.project.characters.filter((char) => {
    // Search query filter
    const query = searchQuery.value.trim().toLowerCase()
    const matchesSearch =
      !query ||
      char.displayName.toLowerCase().includes(query) ||
      char.fullName.toLowerCase().includes(query) ||
      char.role.toLowerCase().includes(query)

    if (!matchesSearch) return false

    // Category filter
    if (selectedCategory.value === 'all') return true
    return getCharacterCategory(char) === selectedCategory.value
  })
})

const getInitials = (char: CharacterProfile) => {
  const names = (char.displayName || char.fullName || '??').split(' ')
  if (names.length >= 2) {
    return `${names[0][0]}${names[1][0]}`.toUpperCase()
  }
  return (char.displayName || '??').slice(0, 2).toUpperCase()
}

const hasCustomPortrait = (char: CharacterProfile) => {
  // Checks if portrait is not null and not the default project logo/cover fallback
  return Boolean(char.portrait && char.portrait !== props.project.logo && char.portrait !== props.project.cover)
}
</script>

<template>
  <section class="view view--characters">
    <!-- Header -->
    <div class="view-header">
      <div class="view-header__title-box">
        <div class="view-label-group">
          <span class="view-label">EXPEDIENTES CLASIFICADOS</span>
          <span class="view-header__badge">{{ project.characters.length }} ENTIDADES REGISTRADAS</span>
        </div>
        <h2 class="view-header__heading">Personajes, Manipuladores & Entidades</h2>
      </div>
      <p class="view-header__subtext">
        Registro confidencial de la corporación A.S.P.E. sobre el elenco principal, demonios de alto rango y facciones del inframundo.
      </p>
    </div>

    <!-- Filter & Search Bar -->
    <div class="character-controls">
      <div class="character-controls__filters">
        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': selectedCategory === 'all' }"
          @click="selectedCategory = 'all'"
        >
          <span>TODOS</span>
          <small>({{ project.characters.length }})</small>
        </button>

        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': selectedCategory === 'protagonist' }"
          @click="selectedCategory = 'protagonist'"
        >
          <span>PROTAGONISTAS</span>
        </button>

        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': selectedCategory === 'aspe' }"
          @click="selectedCategory = 'aspe'"
        >
          <span>A.S.P.E. CORP</span>
        </button>

        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': selectedCategory === 'underworld' }"
          @click="selectedCategory = 'underworld'"
        >
          <span>INFRAMUNDO & MAFIA</span>
        </button>

        <button
          type="button"
          class="filter-chip"
          :class="{ 'filter-chip--active': selectedCategory === 'civilian' }"
          @click="selectedCategory = 'civilian'"
        >
          <span>OTROS / CONTACTOS</span>
        </button>
      </div>

      <div class="character-controls__search">
        <i class="bi bi-search"></i>
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Buscar por nombre o rol..."
          aria-label="Buscar personajes"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="character-controls__clear-btn"
          @click="searchQuery = ''"
        >
          <i class="bi bi-x"></i>
        </button>
      </div>
    </div>

    <!-- Main Dossier Stage -->
    <div class="character-stage">
      <!-- Left Roster Column -->
      <aside class="character-roster">
        <div class="character-roster__top">
          <span class="view-label">LISTADO DE AGENTES</span>
          <span class="character-roster__count">{{ filteredCharacters.length }} / {{ project.characters.length }}</span>
        </div>

        <div class="character-list">
          <button
            v-for="(character, idx) in filteredCharacters"
            :key="character.id"
            class="character-tab"
            :class="{ 'character-tab--active': character.id === activeId }"
            type="button"
            :style="{ '--char-accent': character.accent || '#ff2a55' }"
            @click="activeId = character.id"
          >
            <!-- Portrait thumbnail or Monogram placeholder -->
            <div class="character-tab__avatar">
              <img
                v-if="hasCustomPortrait(character)"
                :src="character.portrait!"
                :alt="character.displayName"
                class="character-tab__avatar-img"
              />
              <div v-else class="character-tab__monogram">
                {{ getInitials(character) }}
              </div>
            </div>

            <!-- Meta details -->
            <div class="character-tab__info">
              <div class="character-tab__row">
                <strong class="character-tab__name">{{ character.displayName }}</strong>
                <span class="character-tab__id">#{{ character.id }}</span>
              </div>
              <span class="character-tab__role">{{ character.role }}</span>
            </div>

            <div class="character-tab__active-bar"></div>
          </button>

          <div v-if="filteredCharacters.length === 0" class="character-list__empty">
            <i class="bi bi-person-x"></i>
            <span>No se encontraron personajes que coincidan con la búsqueda.</span>
          </div>
        </div>
      </aside>

      <!-- Right Spotlight Dossier -->
      <article v-if="activeCharacter" class="character-spotlight" :style="{ '--char-accent': activeCharacter.accent || '#ff2a55' }">
        <!-- Spotlight Dossier Header -->
        <div class="character-spotlight__dossier-bar">
          <div class="character-spotlight__dossier-code">
            <i class="bi bi-shield-lock-fill"></i>
            <span>EXPEDIENTE CLASIFICADO // ASPE-DOC-{{ activeCharacter.id }}</span>
          </div>
          <span class="character-spotlight__clearance">NIVEL 4 AUTORIZADO</span>
        </div>

        <div class="character-spotlight__main-grid">
          <!-- Visual Art Column -->
          <div class="character-spotlight__visual">
            <div class="character-spotlight__art-box">
              <div class="character-spotlight__hud-corner character-spotlight__hud-corner--tl"></div>
              <div class="character-spotlight__hud-corner character-spotlight__hud-corner--tr"></div>
              <div class="character-spotlight__hud-corner character-spotlight__hud-corner--bl"></div>
              <div class="character-spotlight__hud-corner character-spotlight__hud-corner--br"></div>

              <img
                v-if="hasCustomPortrait(activeCharacter)"
                :src="activeCharacter.portrait!"
                :alt="activeCharacter.displayName"
                class="character-spotlight__portrait-img"
              />
              <div v-else class="character-spotlight__monogram-stage">
                <div class="character-spotlight__radar-grid"></div>
                <div class="character-spotlight__large-initials">
                  {{ getInitials(activeCharacter) }}
                </div>
                <div class="character-spotlight__no-art-tag">
                  <i class="bi bi-fingerprint"></i>
                  RETRATO CLASIFICADO
                </div>
              </div>

              <!-- Visual Signal Badge -->
              <div class="character-spotlight__signal">
                <span class="view-label">IDENTIDAD</span>
                <strong class="character-spotlight__signal-name">{{ activeCharacter.displayName }}</strong>
                <small class="character-spotlight__signal-full">{{ activeCharacter.fullName }}</small>
              </div>
            </div>
          </div>

          <!-- Text Details Column -->
          <div class="character-spotlight__details">
            <div class="character-spotlight__role-tag">
              <span class="role-badge">{{ activeCharacter.role }}</span>
            </div>

            <h3 class="character-spotlight__full-title">{{ activeCharacter.fullName }}</h3>

            <p v-if="activeCharacter.tagline" class="character-spotlight__quote">
              <i class="bi bi-quote"></i>
              {{ activeCharacter.tagline }}
            </p>

            <div class="character-spotlight__bio-box">
              <span class="view-label">INFORME DE OBSERVACIÓN</span>
              <p class="character-spotlight__bio-text">{{ activeCharacter.bio }}</p>
            </div>

            <!-- Tactical Facts Strip -->
            <div v-if="activeCharacter.facts && activeCharacter.facts.length" class="character-spotlight__facts-section">
              <span class="view-label">DATOS TÁCTICOS & NOTAS</span>
              <div class="fact-strip">
                <article v-for="fact in activeCharacter.facts" :key="fact.label" class="fact-tile">
                  <span class="fact-tile__label">{{ fact.label }}</span>
                  <strong class="fact-tile__value">{{ fact.value }}</strong>
                </article>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>
