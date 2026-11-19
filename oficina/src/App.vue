<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import TopBar from './components/TopBar.vue';
import OfficeMap from './components/OfficeMap.vue';
import CreationModal from './components/CreationModal.vue';
import { officeSignalR } from './services/officeSignalR';
import type { ChaosType, OfficeEntity } from './types/office';

const toastMessage = ref<string | null>(null);
const isCreatorOpen = ref<boolean>(false);
let toastTimer: any = null;

function showToast(msg: string) {
  toastMessage.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.value = null;
  }, 4000);
}

function handleTriggerChaos(type: ChaosType) {
  officeSignalR.triggerChaos(type);
  const titles: Record<ChaosType, string> = {
    Pizza: '🍕 ¡Pizza Gratis anunciada en la Cafetería!',
    ServerDown: '🚨 ¡Alerta P0! Servidores caídos, pánico general',
    HappyHour: '🪩 ¡Hora Feliz! Modo Viernes activado',
    None: 'Caos desactivado',
  };
  showToast(titles[type] || '¡Evento de Caos desatado!');
}

function handleEntityClicked(entity: OfficeEntity) {
  const quote = entity.catchphrase || '¡Hola! Estoy trabajando duro en la oficina.';
  showToast(`💬 ${entity.name}: "${quote}"`);
}

function handleOpenCreator() {
  isCreatorOpen.value = true;
}

async function handleEntityCreated(entity: OfficeEntity) {
  const created = await officeSignalR.createEntity(entity);
  const name = created?.name || entity.name;
  showToast(`🎉 ¡${name} se ha unido a la oficina con éxito!`);
}

onMounted(() => {
  officeSignalR.start();
});

onUnmounted(() => {
  officeSignalR.stop();
});
</script>

<template>
  <div class="min-h-screen w-full bg-[#0a0f1d] flex flex-col font-sans select-none text-slate-100">
    <!-- Barra Superior -->
    <TopBar
      :connection-status="officeSignalR.connectionStatus.value"
      :entity-count="officeSignalR.entities.value.length"
      :chaos-state="officeSignalR.chaosState.value"
      @trigger-chaos="handleTriggerChaos"
      @open-creator="handleOpenCreator"
    />

    <!-- Toast Flotante -->
    <transition
      enter-active-class="transition duration-300 ease-out"
      enter-from-class="transform -translate-y-4 opacity-0"
      enter-to-class="transform translate-y-0 opacity-100"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="toastMessage"
        class="fixed top-18 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-slate-900/95 border-2 border-cyan-400 text-cyan-200 text-xs sm:text-sm font-bold rounded-xl shadow-2xl backdrop-blur-md flex items-center gap-2 max-w-md text-center pointer-events-none"
      >
        <span>{{ toastMessage }}</span>
      </div>
    </transition>

    <!-- Modal de Creación Pixel Art -->
    <CreationModal
      v-if="isCreatorOpen"
      @close="isCreatorOpen = false"
      @created="handleEntityCreated"
    />

    <!-- Mapa 2.5D de la Oficina -->
    <main class="flex-1 w-full flex flex-col relative overflow-hidden">
      <OfficeMap
        :entities="officeSignalR.entities.value"
        @entity-clicked="handleEntityClicked"
      />
    </main>
  </div>
</template>