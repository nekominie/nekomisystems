<script setup lang="ts">
import { computed } from 'vue';
import type { OfficeEntity } from '../types/office';

const props = defineProps<{
  entity: OfficeEntity;
  isDragging?: boolean;
}>();

const emit = defineEmits<{
  (e: 'start-drag', entity: OfficeEntity, event: MouseEvent | TouchEvent): void;
  (e: 'interact', entity: OfficeEntity): void;
}>();

const roleIcon = computed(() => {
  switch (props.entity.role) {
    case 'Dev': return '💻';
    case 'Manager': return '📋';
    case 'SysAdmin': return '🖧';
    case 'Intern': return '🐣';
    case 'Roomba': return '🤖';
    case 'Cat': return '🐱';
    case 'Bug': return '🐛';
    case 'FoodProp': return '🍕';
    default: return '📦';
  }
});

const stateClass = computed(() => {
  switch (props.entity.state) {
    case 'Moving': return 'anim-moving';
    case 'Working': return 'anim-working';
    case 'Panicking': return 'anim-panicking';
    case 'Dancing': return 'anim-dancing';
    default: return '';
  }
});

const depthZ = computed(() => Math.round(props.entity.y) + 100);

function handleMouseDown(e: MouseEvent) {
  if (e.button !== 0) return; // solo click izquierdo
  emit('start-drag', props.entity, e);
}

function handleTouchStart(e: TouchEvent) {
  emit('start-drag', props.entity, e);
}
</script>

<template>
  <div
    class="absolute cursor-grab select-none will-change-transform"
    :class="[
      isDragging ? 'paper-standee-dragging pointer-events-none' : 'paper-standee',
      stateClass,
    ]"
    :style="{
      left: `${entity.x}px`,
      top: `${entity.y}px`,
      zIndex: isDragging ? 9999 : depthZ,
      transform: 'translate(-50%, -90%)',
      transition: isDragging ? 'none' : 'left 0.8s cubic-bezier(0.25, 1, 0.5, 1), top 0.8s cubic-bezier(0.25, 1, 0.5, 1)',
    }"
    @mousedown="handleMouseDown"
    @touchstart.passive="handleTouchStart"
    @click="emit('interact', entity)"
    :title="`${entity.name} (${entity.role}) - Creado por: ${entity.creator}\nFrase: ${entity.catchphrase}`"
  >
    <!-- Globo de Texto estilo Cómic -->
    <div
      v-if="entity.currentSpeech"
      class="comic-bubble absolute -top-12 left-1/2 -translate-x-1/2 bg-white text-slate-900 border-2 border-slate-900 px-3 py-1.5 rounded-xl shadow-xl whitespace-nowrap text-xs font-black z-30 pointer-events-none max-w-xs truncate"
    >
      {{ entity.currentSpeech }}
    </div>

    <!-- Contenedor del Sprite con Efecto Papel -->
    <div class="relative w-16 h-16 flex items-center justify-center">
      <!-- Sombra de contacto en el piso -->
      <div class="absolute bottom-1 w-12 h-3.5 bg-black/40 rounded-full blur-[2px] -z-10"></div>

      <!-- Imagen / SVG del Sprite -->
      <img
        :src="entity.spriteBase64"
        :alt="entity.name"
        class="w-16 h-16 object-contain pointer-events-none drop-shadow-sm transition-transform duration-150"
      />

      <!-- Indicador de Pánico / Signos -->
      <span v-if="entity.state === 'Panicking'" class="absolute -top-2 right-1 text-base animate-bounce">
        ❗
      </span>
      <span v-else-if="entity.state === 'Dancing'" class="absolute -top-2 right-0 text-base animate-pulse">
        🎵
      </span>
      <span v-else-if="entity.state === 'Working'" class="absolute -top-1 right-1 text-xs">
        ⚡
      </span>
    </div>

    <!-- Placa de Identificación (Name Tag) -->
    <div class="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-slate-700/90 text-white rounded-full px-2 py-0.5 flex items-center gap-1 shadow-md whitespace-nowrap pointer-events-none">
      <span class="text-[10px]">{{ roleIcon }}</span>
      <span class="text-[10px] font-black tracking-tight text-slate-100 max-w-[80px] truncate">
        {{ entity.name }}
      </span>
    </div>
  </div>
</template>
