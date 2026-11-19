<script setup lang="ts">
import type { ZoneDefinition } from '../types/office';

defineProps<{
  zone: ZoneDefinition;
}>();
</script>

<template>
  <div
    class="absolute rounded-2xl border-2 transition-all duration-300 shadow-xl overflow-hidden select-none pointer-events-none"
    :class="[zone.borderColor]"
    :style="{
      left: `${zone.minX}px`,
      top: `${zone.minY}px`,
      width: `${zone.maxX - zone.minX}px`,
      height: `${zone.maxY - zone.minY}px`,
    }"
  >
    <!-- Fondo texturizado de zona -->
    <div class="absolute inset-0 opacity-80" :class="zone.bgGradient"></div>

    <!-- Etiqueta de la Zona -->
    <div class="absolute top-2.5 left-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-lg backdrop-blur-md shadow-md border border-white/10" :class="zone.badgeBg">
      <span class="text-base">{{ zone.icon }}</span>
      <div>
        <h3 class="text-xs font-black uppercase tracking-wider text-white leading-none">
          {{ zone.name }}
        </h3>
        <span class="text-[9px] text-white/70 block font-mono">
          {{ zone.subtitle }}
        </span>
      </div>
    </div>

    <!-- Muebles / Decoraciones específicas de cada zona en SVG/HTML -->

    <!-- 1. Cafetería -->
    <template v-if="zone.id === 'cafeteria'">
      <!-- Barra y Cafetera -->
      <div class="absolute right-4 top-4 w-28 h-12 bg-amber-950/90 border border-amber-600/60 rounded-lg flex items-center justify-around px-2 shadow-md">
        <!-- Máquina de café con vapor animado -->
        <div class="relative flex flex-col items-center">
          <span class="absolute -top-3 text-[10px] animate-bounce opacity-80">♨️</span>
          <span class="text-xl">☕</span>
        </div>
        <!-- Microondas -->
        <div class="w-7 h-6 bg-slate-800 border border-slate-600 rounded flex items-center justify-center text-[9px] text-amber-400 font-mono">
          12:00
        </div>
        <!-- Donas y Pizza -->
        <span class="text-base" title="Caja de donas">🍩</span>
      </div>

      <!-- Mesa redonda con sillas -->
      <div class="absolute left-8 bottom-6 w-24 h-24 rounded-full border-4 border-amber-900 bg-amber-800/80 shadow-inner flex items-center justify-center">
        <span class="text-2xl drop-shadow">🍕</span>
        <!-- Sillas alrededor -->
        <div class="absolute -top-3 w-7 h-4 bg-amber-700 border border-amber-950 rounded-t-md"></div>
        <div class="absolute -bottom-3 w-7 h-4 bg-amber-700 border border-amber-950 rounded-b-md"></div>
        <div class="absolute -left-3 h-7 w-4 bg-amber-700 border border-amber-950 rounded-l-md"></div>
        <div class="absolute -right-3 h-7 w-4 bg-amber-700 border border-amber-950 rounded-r-md"></div>
      </div>
    </template>

    <!-- 2. Islas de Escritorios -->
    <template v-if="zone.id === 'desks'">
      <!-- Cubículos / Escritorios fila superior -->
      <div class="absolute top-10 left-6 right-6 flex justify-around">
        <div v-for="i in 3" :key="'desk-top-' + i" class="relative w-28 h-18 bg-slate-800/90 border-2 border-slate-700 rounded-lg p-2 flex flex-col justify-between shadow-lg">
          <!-- Monitores duales -->
          <div class="flex justify-center gap-1.5">
            <div class="w-10 h-7 bg-slate-950 border border-sky-500/50 rounded flex items-center justify-center text-[7px] text-emerald-400 font-mono overflow-hidden">
              &gt;_ code
            </div>
            <div class="w-10 h-7 bg-slate-950 border border-sky-500/50 rounded flex items-center justify-center text-[7px] text-sky-400 font-mono">
              [Slack]
            </div>
          </div>
          <!-- Teclado y café -->
          <div class="flex items-center justify-between px-1">
            <div class="w-12 h-2.5 bg-slate-700 rounded-xs"></div>
            <span class="text-[10px]">☕</span>
          </div>
        </div>
      </div>

      <!-- Cubículos / Escritorios fila inferior -->
      <div class="absolute bottom-6 left-6 right-6 flex justify-around">
        <div v-for="i in 3" :key="'desk-bot-' + i" class="relative w-28 h-18 bg-slate-800/90 border-2 border-slate-700 rounded-lg p-2 flex flex-col justify-between shadow-lg">
          <!-- Teclado y taza -->
          <div class="flex items-center justify-between px-1">
            <div class="w-12 h-2.5 bg-slate-700 rounded-xs"></div>
            <span class="text-[10px]">🥤</span>
          </div>
          <!-- Monitores -->
          <div class="flex justify-center gap-1.5">
            <div class="w-10 h-7 bg-slate-950 border border-emerald-500/50 rounded flex items-center justify-center text-[7px] text-emerald-400 font-mono">
              git log
            </div>
            <div class="w-10 h-7 bg-slate-950 border border-emerald-500/50 rounded flex items-center justify-center text-[7px] text-amber-400 font-mono">
              Build: OK
            </div>
          </div>
        </div>
      </div>

      <!-- Planta decorativa central -->
      <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-emerald-900/60 border border-emerald-500/40 flex items-center justify-center text-lg">
        🪴
      </div>
    </template>

    <!-- 3. Sala de Juntas -->
    <template v-if="zone.id === 'meeting'">
      <!-- Pizarrón de Ideas en la pared superior -->
      <div class="absolute top-3 right-6 w-48 h-10 bg-slate-100 border-2 border-slate-400 rounded p-1 flex items-center justify-around shadow-md">
        <div class="w-5 h-5 bg-yellow-300 rounded-xs shadow text-[6px] font-bold text-slate-800 flex items-center justify-center">OKRs</div>
        <div class="w-5 h-5 bg-pink-300 rounded-xs shadow text-[6px] font-bold text-slate-800 flex items-center justify-center">Sprint</div>
        <div class="w-5 h-5 bg-cyan-300 rounded-xs shadow text-[6px] font-bold text-slate-800 flex items-center justify-center">Q4</div>
        <div class="h-6 w-14 flex items-end gap-0.5">
          <div class="w-2.5 h-2 bg-emerald-500"></div>
          <div class="w-2.5 h-4 bg-emerald-500"></div>
          <div class="w-2.5 h-6 bg-emerald-600"></div>
        </div>
      </div>

      <!-- Mesa Ovalada Grande de Conferencia -->
      <div class="absolute left-6 bottom-6 right-6 h-36 rounded-3xl border-4 border-amber-950 bg-amber-900/90 shadow-2xl flex items-center justify-center">
        <!-- Centro de mesa con proyector / laptops -->
        <div class="flex items-center gap-4">
          <div class="w-8 h-6 bg-slate-800 border border-slate-600 rounded text-[9px] flex items-center justify-center text-sky-300">
            📽️
          </div>
          <span class="text-xs text-amber-200/80 font-mono font-bold">MESA DE DECISIONES</span>
          <span class="text-sm">☕</span>
        </div>

        <!-- Sillas ejecutivas alrededor -->
        <div class="absolute -top-3 left-10 w-8 h-4 bg-slate-900 border border-slate-700 rounded-t-md"></div>
        <div class="absolute -top-3 left-28 w-8 h-4 bg-slate-900 border border-slate-700 rounded-t-md"></div>
        <div class="absolute -top-3 right-10 w-8 h-4 bg-slate-900 border border-slate-700 rounded-t-md"></div>
        <div class="absolute -bottom-3 left-10 w-8 h-4 bg-slate-900 border border-slate-700 rounded-b-md"></div>
        <div class="absolute -bottom-3 left-28 w-8 h-4 bg-slate-900 border border-slate-700 rounded-b-md"></div>
        <div class="absolute -bottom-3 right-10 w-8 h-4 bg-slate-900 border border-slate-700 rounded-b-md"></div>
      </div>
    </template>

    <!-- 4. Cuarto de Servidores -->
    <template v-if="zone.id === 'servers'">
      <!-- 3 Racks de Servidores con LEDs parpadeantes -->
      <div class="absolute inset-x-6 top-12 bottom-6 flex justify-around items-center">
        <div v-for="r in 3" :key="'rack-' + r" class="w-20 h-48 bg-slate-950 border-2 border-slate-700 rounded-lg p-2 flex flex-col justify-between shadow-2xl relative overflow-hidden">
          <!-- Bandejas con luces -->
          <div v-for="slot in 5" :key="'slot-' + slot" class="h-6 w-full bg-slate-900 border border-slate-800 rounded flex items-center justify-between px-1.5">
            <div class="flex gap-1">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span class="w-1.5 h-1.5 rounded-full bg-sky-400"></span>
            </div>
            <div class="flex gap-0.5">
              <span class="w-1 h-2 bg-slate-700"></span>
              <span class="w-1 h-2 bg-slate-700"></span>
              <span class="w-1 h-2 bg-slate-700"></span>
            </div>
            <span class="w-1.5 h-1.5 rounded-full" :class="slot === 2 ? 'bg-amber-400 animate-ping' : 'bg-emerald-500'"></span>
          </div>

          <!-- Etiqueta de rack -->
          <div class="text-[8px] font-mono text-center text-slate-400 border-t border-slate-800 pt-0.5">
            RACK-0{{ r }}
          </div>
        </div>
      </div>

      <!-- Señal de advertencia -->
      <div class="absolute bottom-2 right-3 text-xs flex items-center gap-1 font-mono text-yellow-400/80">
        <span>⚠️</span> <span>18°C CLOUD</span>
      </div>
    </template>

    <!-- 5. Garrafón de Agua / Zona de Chisme -->
    <template v-if="zone.id === 'watercooler'">
      <!-- Dispensador de agua -->
      <div class="absolute top-14 left-8 flex flex-col items-center">
        <!-- Garrafón azul con burbujas -->
        <div class="w-10 h-14 bg-sky-400/80 border-2 border-sky-300 rounded-t-xl rounded-b-md shadow-lg flex flex-col items-center justify-center relative overflow-hidden">
          <div class="absolute w-2 h-2 rounded-full bg-white/70 top-3 left-2 animate-bounce"></div>
          <div class="absolute w-1.5 h-1.5 rounded-full bg-white/60 top-7 right-3 animate-ping"></div>
          <span class="text-[8px] font-bold text-sky-950 font-mono">H2O</span>
        </div>
        <!-- Base dispensadora -->
        <div class="w-12 h-14 bg-slate-200 border-2 border-slate-400 rounded-b-lg flex flex-col items-center justify-around py-1 shadow-md">
          <div class="flex gap-2">
            <div class="w-2 h-2 rounded-full bg-blue-500"></div>
            <div class="w-2 h-2 rounded-full bg-red-500"></div>
          </div>
          <span class="text-[7px] text-slate-600 font-bold">DISPENSADOR</span>
        </div>
      </div>

      <!-- Sofá de descanso / Chisme -->
      <div class="absolute bottom-6 right-6 w-36 h-20 bg-teal-800 border-2 border-teal-600 rounded-2xl p-2 shadow-xl flex items-center justify-around">
        <div class="w-7 h-14 bg-teal-900 border border-teal-700 rounded-lg"></div>
        <div class="text-center">
          <span class="text-xl">🛋️</span>
          <span class="block text-[8px] font-bold text-teal-200 uppercase tracking-tighter">Sillón Relax</span>
        </div>
        <div class="w-7 h-14 bg-teal-900 border border-teal-700 rounded-lg"></div>
      </div>

      <!-- Pizarra de chismes / anuncios -->
      <div class="absolute top-4 right-6 w-28 h-16 bg-amber-900/60 border-2 border-amber-800 rounded p-1 flex flex-wrap gap-1">
        <span class="text-[8px] bg-yellow-200 text-slate-900 p-0.5 rounded shadow">¡Cumple de Ana! 🎉</span>
        <span class="text-[8px] bg-pink-200 text-slate-900 p-0.5 rounded shadow">¿Quién trajo galletas?</span>
      </div>
    </template>

  </div>
</template>
