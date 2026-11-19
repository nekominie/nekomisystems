<script setup lang="ts">
import { computed } from 'vue';
import type { ChaosState } from '../types/office';

const props = defineProps<{
  chaosState: ChaosState;
}>();

const isActive = computed(() => props.chaosState.isActive);
const type = computed(() => props.chaosState.type);
</script>

<template>
  <div v-if="isActive" class="absolute inset-0 pointer-events-none z-30 overflow-hidden">
    
    <!-- 1. Caos de PIZZA GRATIS 🍕 -->
    <template v-if="type === 'Pizza'">
      <div class="absolute inset-0 bg-amber-500/10 border-4 border-amber-400/50 rounded-2xl animate-pulse"></div>
      <!-- Lluvia de rebanadas de pizza cayendo -->
      <div v-for="i in 12" :key="'pizza-' + i"
        class="absolute text-3xl animate-bounce"
        :style="{
          left: `${(i * 8.3)}%`,
          top: `${(i * 7) % 60 + 10}%`,
          animationDuration: `${1.2 + (i % 4) * 0.4}s`,
          animationDelay: `${(i % 5) * 0.2}s`,
        }"
      >
        🍕
      </div>
    </template>

    <!-- 2. Caos de SE CAYÓ PRODUCCIÓN 🚨 -->
    <template v-if="type === 'ServerDown'">
      <!-- Luces rojas de emergencia parpadeantes -->
      <div class="absolute inset-0 bg-red-600/15 border-4 border-red-500/70 rounded-2xl animate-pulse"></div>
      
      <!-- Sirena giratoria en la esquina -->
      <div class="absolute top-4 right-6 text-3xl animate-spin" style="animation-duration: 2s;">
        🚨
      </div>
      <div class="absolute top-4 left-6 text-3xl animate-spin" style="animation-duration: 2s;">
        🚨
      </div>

      <!-- Humo y llamas sobre el cuarto de servidores (x: 850-1150, y: 420-700) -->
      <div class="absolute left-[880px] top-[430px] text-4xl animate-bounce">
        🔥
      </div>
      <div class="absolute left-[1050px] top-[460px] text-3xl animate-bounce" style="animation-delay: 0.3s;">
        💥
      </div>
      <div class="absolute left-[970px] top-[500px] text-4xl animate-bounce" style="animation-delay: 0.5s;">
        🔥
      </div>
    </template>

    <!-- 3. Caos de HORA FELIZ 🪩 -->
    <template v-if="type === 'HappyHour'">
      <div class="absolute inset-0 bg-purple-600/10 border-4 border-fuchsia-500/50 rounded-2xl"></div>

      <!-- Bola de Discoteca colgando del centro del techo -->
      <div class="absolute top-0 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <div class="w-1 h-8 bg-slate-400"></div>
        <div class="text-4xl animate-spin" style="animation-duration: 4s;">
          🪩
        </div>
      </div>

      <!-- Luces de discoteca en el suelo -->
      <div class="absolute inset-0 opacity-25 mix-blend-screen bg-gradient-to-tr from-cyan-500 via-pink-500 to-yellow-400 animate-pulse"></div>

      <!-- Notas musicales flotantes -->
      <div v-for="n in 8" :key="'note-' + n"
        class="absolute text-2xl animate-bounce text-pink-300"
        :style="{
          left: `${15 + n * 10}%`,
          top: `${20 + (n * 13) % 50}%`,
          animationDuration: `${0.8 + (n % 3) * 0.3}s`
        }"
      >
        {{ n % 2 === 0 ? '🎵' : '🎶' }}
      </div>
    </template>

  </div>
</template>
