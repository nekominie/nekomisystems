<script setup lang="ts">
import { computed } from 'vue';
import type { ChaosState, ChaosType } from '../types/office';

const props = defineProps<{
  connectionStatus: 'connected' | 'connecting' | 'reconnecting' | 'disconnected';
  entityCount: number;
  chaosState: ChaosState;
}>();

const emit = defineEmits<{
  (e: 'trigger-chaos', type: ChaosType): void;
  (e: 'open-creator'): void;
}>();

const statusBadge = computed(() => {
  switch (props.connectionStatus) {
    case 'connected':
      return { text: 'En Vivo', class: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', dot: 'bg-emerald-400 animate-pulse' };
    case 'connecting':
      return { text: 'Conectando...', class: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40', dot: 'bg-yellow-400 animate-ping' };
    case 'reconnecting':
      return { text: 'Reconectando...', class: 'bg-amber-500/20 text-amber-300 border-amber-500/40', dot: 'bg-amber-400 animate-bounce' };
    default:
      return { text: 'Desconectado', class: 'bg-red-500/20 text-red-300 border-red-500/40', dot: 'bg-red-500' };
  }
});

const isChaosActive = computed(() => props.chaosState.isActive);
</script>

<template>
  <header class="w-full bg-slate-900/90 backdrop-blur-md border-b border-slate-700/80 px-4 py-2.5 shadow-lg shrink-0 z-40 sticky top-0">
    <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
      
      <!-- Izquierda: Título y Estados -->
      <div class="flex items-center gap-3">
        <a
          href="../"
          class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 flex items-center justify-center text-slate-300 hover:text-white transition-all text-sm shrink-0"
          title="Volver a NekomiSystems"
        >
          ⬅
        </a>

        <div class="flex items-center gap-2.5">
          <span class="text-2xl drop-shadow">🏢</span>
          <div>
            <div class="flex items-center gap-2">
              <h1 class="text-base sm:text-lg font-black tracking-wide bg-gradient-to-r from-amber-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent uppercase">
                La Oficina del Caos
              </h1>
              <span
                class="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold rounded-full border"
                :class="statusBadge.class"
              >
                <span class="w-1.5 h-1.5 rounded-full" :class="statusBadge.dot"></span>
                {{ statusBadge.text }}
              </span>
            </div>
            <p class="text-[11px] text-slate-400 hidden sm:block">
              Shared Sandbox en Tiempo Real · Empleados autónomos y Caos interactivo
            </p>
          </div>
        </div>
      </div>

      <!-- Centro: Botones de Caos Global -->
      <div class="flex items-center gap-2">
        <span class="text-[10px] font-bold text-slate-400 uppercase tracking-widest hidden md:inline-block mr-1">
          Caos Global:
        </span>

        <!-- Botón 1: Pizza -->
        <button
          type="button"
          @click="emit('trigger-chaos', 'Pizza')"
          class="group relative px-2.5 sm:px-3 py-1.5 rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 shadow-md"
          :class="isChaosActive && chaosState.type === 'Pizza'
            ? 'bg-amber-500 text-slate-950 border-amber-300 ring-2 ring-amber-400 animate-pulse'
            : 'bg-amber-950/40 hover:bg-amber-900/60 text-amber-200 border-amber-600/50 hover:border-amber-400'"
          title="Todos corren a la cafetería por comida gratis"
        >
          <span class="text-base group-hover:scale-125 transition-transform">🍕</span>
          <span class="hidden xs:inline">¡Pizza Gratis!</span>
        </button>

        <!-- Botón 2: Se Cayó Prod -->
        <button
          type="button"
          @click="emit('trigger-chaos', 'ServerDown')"
          class="group relative px-2.5 sm:px-3 py-1.5 rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 shadow-md"
          :class="isChaosActive && chaosState.type === 'ServerDown'
            ? 'bg-rose-600 text-white border-rose-300 ring-2 ring-rose-400 animate-pulse'
            : 'bg-rose-950/40 hover:bg-rose-900/60 text-rose-200 border-rose-600/50 hover:border-rose-400'"
          title="Fuego en servidores, pánico y gritos en la oficina"
        >
          <span class="text-base group-hover:scale-125 transition-transform">🚨</span>
          <span class="hidden xs:inline">¡Se Cayó Prod!</span>
        </button>

        <!-- Botón 3: Hora Feliz -->
        <button
          type="button"
          @click="emit('trigger-chaos', 'HappyHour')"
          class="group relative px-2.5 sm:px-3 py-1.5 rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 shadow-md"
          :class="isChaosActive && chaosState.type === 'HappyHour'
            ? 'bg-purple-600 text-white border-purple-300 ring-2 ring-purple-400 animate-pulse'
            : 'bg-purple-950/40 hover:bg-purple-900/60 text-purple-200 border-purple-600/50 hover:border-purple-400'"
          title="Música disco y baile para todo el equipo"
        >
          <span class="text-base group-hover:scale-125 transition-transform">🪩</span>
          <span class="hidden xs:inline">¡Hora Feliz!</span>
        </button>
      </div>

      <!-- Derecha: Conteo y Botón de Creación -->
      <div class="flex items-center gap-2.5">
        <div class="hidden lg:flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800/80 border border-slate-700 text-xs font-mono text-slate-300">
          <span>👥</span>
          <span class="font-bold text-sky-400">{{ entityCount }}</span>
          <span class="text-slate-500">/ 80</span>
        </div>

        <button
          type="button"
          @click="emit('open-creator')"
          class="px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-xs shadow-md shadow-cyan-500/20 border border-cyan-400/40 flex items-center gap-1.5 active:scale-95 transition-all"
        >
          <span>➕</span>
          <span>Crear Empleado</span>
        </button>
      </div>

    </div>

    <!-- Banner animado de Caos Activo -->
    <div
      v-if="isChaosActive"
      class="mt-2 py-1 px-3 rounded-md text-xs font-bold text-center flex items-center justify-center gap-2 shadow-inner"
      :class="{
        'bg-amber-500 text-slate-950': chaosState.type === 'Pizza',
        'bg-rose-600 text-white': chaosState.type === 'ServerDown',
        'bg-purple-600 text-white': chaosState.type === 'HappyHour',
      }"
    >
      <span class="animate-bounce">⚡</span>
      <span>{{ chaosState.description }}</span>
    </div>
  </header>
</template>
