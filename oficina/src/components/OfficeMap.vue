<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import type { OfficeEntity, ZoneDefinition } from '../types/office';
import OfficeZoneView from './OfficeZoneView.vue';
import OfficeEntityView from './OfficeEntityView.vue';
import ChaosOverlay from './ChaosOverlay.vue';
import { officeSignalR } from '../services/officeSignalR';

const props = defineProps<{
  entities: OfficeEntity[];
}>();

const emit = defineEmits<{
  (e: 'entity-clicked', entity: OfficeEntity): void;
}>();

// Definición de las 5 Zonas Imán
const zones: ZoneDefinition[] = [
  {
    id: 'cafeteria',
    name: 'Cafetería & Snacks',
    subtitle: 'Comida, pizzas y cafeína',
    icon: '☕',
    minX: 50,
    maxX: 300,
    minY: 50,
    maxY: 280,
    bgGradient: 'floor-cafeteria',
    borderColor: 'border-red-600/70',
    badgeBg: 'bg-red-950/90 text-red-200 border-red-500/50',
  },
  {
    id: 'desks',
    name: 'Islas de Cubículos',
    subtitle: 'Producción de código y siestas',
    icon: '💻',
    minX: 350,
    maxX: 800,
    minY: 200,
    maxY: 550,
    bgGradient: 'floor-desks',
    borderColor: 'border-blue-600/70',
    badgeBg: 'bg-blue-950/90 text-blue-200 border-blue-500/50',
  },
  {
    id: 'meeting',
    name: 'Sala de Juntas',
    subtitle: 'Reuniones que pudieron ser un mail',
    icon: '📊',
    minX: 850,
    maxX: 1150,
    minY: 50,
    maxY: 320,
    bgGradient: 'floor-meeting',
    borderColor: 'border-amber-700/80',
    badgeBg: 'bg-amber-950/90 text-amber-200 border-amber-600/50',
  },
  {
    id: 'servers',
    name: 'Cuarto de Servidores',
    subtitle: 'Infraestructura y pánico en producción',
    icon: '🖧',
    minX: 850,
    maxX: 1150,
    minY: 420,
    maxY: 700,
    bgGradient: 'floor-servers',
    borderColor: 'border-emerald-600/70',
    badgeBg: 'bg-slate-950/90 text-emerald-300 border-emerald-500/50',
  },
  {
    id: 'watercooler',
    name: 'Garrafón & Chisme',
    subtitle: 'Punto de reunión y teorías de pasillo',
    icon: '💧',
    minX: 80,
    maxX: 300,
    minY: 450,
    maxY: 680,
    bgGradient: 'floor-watercooler',
    borderColor: 'border-teal-600/70',
    badgeBg: 'bg-teal-950/90 text-teal-200 border-teal-500/50',
  },
];

const mapContainer = ref<HTMLElement | null>(null);

// Estado de Drag & Drop
const draggingEntityId = ref<string | null>(null);
const dragGhost = ref<{ id: string; x: number; y: number } | null>(null);

function startDrag(entity: OfficeEntity, event: MouseEvent | TouchEvent) {
  draggingEntityId.value = entity.id;
  dragGhost.value = { id: entity.id, x: entity.x, y: entity.y };

  window.addEventListener('mousemove', onDragMove);
  window.addEventListener('mouseup', onDragEnd);
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onDragEnd);
}

function updateDragPosition(clientX: number, clientY: number) {
  if (!mapContainer.value || !dragGhost.value) return;

  const rect = mapContainer.value.getBoundingClientRect();
  const scaleX = 1200 / rect.width;
  const scaleY = 750 / rect.height;

  const rawX = (clientX - rect.left) * scaleX;
  const rawY = (clientY - rect.top) * scaleY;

  // Clampear al mapa 1200x750
  const clampedX = Math.round(Math.max(40, Math.min(1160, rawX)));
  const clampedY = Math.round(Math.max(40, Math.min(710, rawY)));

  dragGhost.value.x = clampedX;
  dragGhost.value.y = clampedY;

  // Actualizar la entidad localmente para feedback inmediato
  const target = props.entities.find((e) => e.id === dragGhost.value?.id);
  if (target) {
    target.x = clampedX;
    target.y = clampedY;
  }
}

function onDragMove(e: MouseEvent) {
  updateDragPosition(e.clientX, e.clientY);
}

function onTouchMove(e: TouchEvent) {
  if (e.touches.length > 0) {
    e.preventDefault();
    updateDragPosition(e.touches[0].clientX, e.touches[0].clientY);
  }
}

function onDragEnd() {
  if (dragGhost.value) {
    const finalX = dragGhost.value.x;
    const finalY = dragGhost.value.y;
    const id = dragGhost.value.id;

    // Enviar nueva posición al backend vía SignalR
    officeSignalR.moveEntity(id, finalX, finalY);
  }

  draggingEntityId.value = null;
  dragGhost.value = null;

  window.removeEventListener('mousemove', onDragMove);
  window.removeEventListener('mouseup', onDragEnd);
  window.removeEventListener('touchmove', onTouchMove);
  window.removeEventListener('touchend', onDragEnd);
}

onUnmounted(() => {
  window.removeEventListener('mousemove', onDragMove);
  window.removeEventListener('mouseup', onDragEnd);
  window.removeEventListener('touchmove', onTouchMove);
  window.removeEventListener('touchend', onDragEnd);
});
</script>

<template>
  <div class="w-full flex-1 flex items-center justify-center p-3 sm:p-6 overflow-auto">
    <!-- Marco de la Oficina (Contenedor lógico fijo de 1200x750) -->
    <div
      ref="mapContainer"
      class="relative w-[1200px] h-[750px] shrink-0 rounded-3xl border-4 border-slate-700/80 shadow-[0_20px_60px_rgba(0,0,0,0.8),inset_0_0_40px_rgba(0,0,0,0.6)] office-grid-floor overflow-hidden"
    >
      <!-- Paredes y Molduras Decorativas 2.5D -->
      <div class="absolute inset-0 pointer-events-none border-b-8 border-slate-900/60 z-20"></div>
      
      <!-- Las 5 Zonas Imán con pisos y decoraciones -->
      <OfficeZoneView
        v-for="zone in zones"
        :key="zone.id"
        :zone="zone"
      />

      <!-- Pasillos / Flechas direccionales sutiles -->
      <div class="absolute left-[320px] top-[140px] text-slate-600/40 font-mono text-[10px] tracking-widest select-none pointer-events-none">
        ▲ SALA DE JUNTAS / CAFETERÍA
      </div>
      <div class="absolute left-[320px] top-[600px] text-slate-600/40 font-mono text-[10px] tracking-widest select-none pointer-events-none">
        ▼ SERVIDORES / GARRAFÓN
      </div>

      <!-- Efecto y Animaciones de Caos Global -->
      <ChaosOverlay :chaos-state="officeSignalR.chaosState.value" />

      <!-- Entidades / Empleados en Vivo (Efecto Papel y Drag & Drop) -->
      <OfficeEntityView
        v-for="entity in entities"
        :key="entity.id"
        :entity="entity"
        :is-dragging="draggingEntityId === entity.id"
        @start-drag="startDrag"
        @interact="emit('entity-clicked', entity)"
      />

      <!-- Pista visual de Drag & Drop en el pie del mapa -->
      <div class="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 bg-slate-950/80 border border-slate-700/60 rounded-full text-[10px] text-slate-400 font-mono flex items-center gap-2 pointer-events-none shadow-md">
        <span>✋</span>
        <span>Haz clic y arrastra a cualquier empleado para moverlo de zona</span>
      </div>
    </div>
  </div>
</template>
