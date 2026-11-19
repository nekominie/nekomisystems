<script setup lang="ts">
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import AnatomySlider from './AnatomySlider.vue';
import VeinStudioModal from './VeinStudioModal.vue';
import { CATEGORY_CONTROLS, CATEGORY_LABELS } from '../config/anatomy';
import { getFocusZoneForControl, type AnatomyCategory, type AnatomyCurvature, type FocusZone } from '../types/dickifier';
import { useDickifierStore } from '../stores/useDickifierStore';

const store = useDickifierStore();
const emit = defineEmits<{
  veinsApplied: [];
  focusChange: [zone: FocusZone];
  'interaction-start': [zone: FocusZone];
  'interaction-end': [];
}>();
const { currentModel } = storeToRefs(store);
const category = ref<AnatomyCategory>('dimensions');
const collapsed = ref(false);
const showVeinStudio = ref(false);
const categories = Object.keys(CATEGORY_LABELS) as AnatomyCategory[];
const vascularKeys = ['veinIntensity', 'veinBlur'];
const controls = computed(() => CATEGORY_CONTROLS[category.value].filter((control) => category.value !== 'skin' || !vascularKeys.includes(control.key)));
const veinControls = CATEGORY_CONTROLS.skin.filter((control) => vascularKeys.includes(control.key));
const values = computed(() => currentModel.value[category.value] as unknown as Record<string, unknown>);
const directions: { value: AnatomyCurvature['direction']; label: string }[] = [
  { value: 'straight', label: 'Recta' }, { value: 'up', label: 'Arriba' },
  { value: 'down', label: 'Abajo' }, { value: 'left', label: 'Izquierda' }, { value: 'right', label: 'Derecha' },
];

function onInteractionStart(key: string) {
  const zone = getFocusZoneForControl(category.value, key);
  store.setInteractingSlider(true, zone);
  emit('focusChange', zone);
  emit('interaction-start', zone);
}

function onInteractionEnd() {
  store.setInteractingSlider(false);
  emit('interaction-end');
}

function updateSlider(key: string, value: number) {
  const zone = getFocusZoneForControl(category.value, key);
  store.setFocusZone(zone);
  const partial = { [key]: value };
  switch (category.value) {
    case 'dimensions': store.updateDimensions(partial); break;
    case 'curvature': store.updateCurvature(partial); break;
    case 'glans': store.updateGlans(partial); break;
    case 'foreskin': store.updateForeskin(partial); break;
    case 'skin': store.updateSkin(partial); break;
  }
}

function updateDirection(event: Event) {
  onInteractionStart('direction');
  const direction = (event.target as HTMLSelectElement).value as AnatomyCurvature['direction'];
  store.updateCurvature({ direction, ...(direction === 'straight' ? { degrees: 0 } : {}) });
  onInteractionEnd();
}

function selectCategory(item: AnatomyCategory) {
  category.value = item;
  const primaryKeys: Record<AnatomyCategory, string> = {
    dimensions: 'length',
    curvature: 'degrees',
    glans: 'length',
    foreskin: 'coverage',
    skin: 'roughness',
  };
  const zone = getFocusZoneForControl(item, primaryKeys[item]);
  store.setFocusZone(zone);
}
</script>

<template>
  <aside class="panel self-start overflow-hidden" aria-label="Inspector anatómico">
    <button class="flex w-full items-center justify-between gap-4 p-5 text-left"
      :aria-expanded="!collapsed" aria-controls="anatomy-controls" @click="collapsed = !collapsed">
      <span><span class="eyebrow">PARÁMETROS DEL MODELO</span><span class="mt-1 block text-sm font-bold">Inspector anatómico</span></span>
      <span class="text-slate-400" aria-hidden="true">{{ collapsed ? '+' : '−' }}</span>
    </button>
    <div v-show="!collapsed" id="anatomy-controls">
      <nav class="flex flex-wrap gap-1 border-y border-slate-800 bg-slate-950/40 p-2" aria-label="Categorías del inspector">
        <button v-for="item in categories" :key="item" class="category-button" :aria-pressed="category === item"
          @click="selectCategory(item)">{{ CATEGORY_LABELS[item] }}</button>
      </nav>
      <div class="space-y-6 p-5">
        <p v-if="category === 'dimensions'" class="text-xs leading-relaxed text-slate-400">Medidas en erección. El perímetro es la circunferencia, no el diámetro.</p>
        <label v-if="category === 'curvature'" class="block space-y-2 text-xs text-slate-300">
          <span>Dirección de la curvatura</span>
          <select :value="currentModel.curvature.direction" class="field w-full"
            @focus="onInteractionStart('direction')"
            @change="updateDirection"
            @blur="onInteractionEnd">
            <option v-for="direction in directions" :key="direction.value" :value="direction.value">{{ direction.label }}</option>
          </select>
        </label>
        <template v-if="category === 'foreskin'">
          <label class="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-300">
            Modelo circuncidado
            <input type="checkbox" class="size-4 accent-indigo-500" :checked="currentModel.foreskin.isCircumcised"
              @focus="onInteractionStart('isCircumcised')"
              @change="onInteractionStart('isCircumcised'); store.updateForeskin({ isCircumcised: ($event.target as HTMLInputElement).checked }); onInteractionEnd()"
              @blur="onInteractionEnd" />
          </label>
          <p class="text-xs leading-relaxed text-slate-400">La cobertura va de retraído (0) a cubierto (1). En modelos circuncidados permanece en 0.</p>
        </template>
        <div v-if="category === 'skin'" class="grid grid-cols-2 gap-3">
          <label class="space-y-2 text-xs text-slate-300">Tono de piel
            <input type="color" :value="currentModel.skin.toneHex" class="color-input"
              @focus="onInteractionStart('toneHex')"
              @input="onInteractionStart('toneHex'); store.updateSkin({ toneHex: ($event.target as HTMLInputElement).value })"
              @blur="onInteractionEnd" />
          </label>
          <label class="space-y-2 text-xs text-slate-300">Color del glande
            <input type="color" :value="currentModel.skin.glansColorHex" class="color-input"
              @focus="onInteractionStart('glansColorHex')"
              @input="onInteractionStart('glansColorHex'); store.updateSkin({ glansColorHex: ($event.target as HTMLInputElement).value })"
              @blur="onInteractionEnd" />
          </label>
        </div>
        <AnatomySlider v-for="control in controls" :id="`${category}-${control.key}`" :key="`${category}-${control.key}`"
          :control="control" :model-value="Number(values[control.key])"
          :disabled="(category === 'foreskin' && currentModel.foreskin.isCircumcised)
            || (category === 'curvature' && control.key === 'degrees' && currentModel.curvature.direction === 'straight')"
          @update:model-value="updateSlider(control.key, $event)"
          @interaction-start="onInteractionStart(control.key)"
          @interaction-end="onInteractionEnd" />
        <p v-if="category === 'glans'" class="text-xs leading-relaxed text-slate-500">Longitud: fracción del largo total. Ancho: proporción del diámetro. Meato y reborde: escala relativa de 0 a 1.</p>
        <section v-if="category === 'skin'" class="space-y-5 rounded-xl border border-indigo-400/30 bg-indigo-500/5 p-4" aria-label="Vascularización y venas">
          <div><h3 class="text-sm font-semibold text-indigo-200">Vascularización y venas</h3><p class="mt-2 text-xs leading-6 text-slate-400">Diseña la superficie con trazos o patrones vasculares ilustrativos.</p></div>
          <button class="primary-button w-full" data-testid="open-vein-studio" @click="showVeinStudio = true">🎨 Abrir Diseñador de Venas</button>
          <AnatomySlider v-for="control in veinControls" :id="`skin-${control.key}`" :key="control.key" :control="control"
            :model-value="Number(values[control.key])"
            @update:model-value="updateSlider(control.key, $event)"
            @interaction-start="onInteractionStart(control.key)"
            @interaction-end="onInteractionEnd" />
          <p class="text-[10px] leading-6 text-slate-500">Con mapa personalizado, relieve y suavizado fino modulan normalScale sin regenerar la malla. El difuminado de bordes real se ajusta dentro del diseñador.</p>
          <button v-if="currentModel.skin.customVeinTexture" class="secondary-button w-full text-rose-300" data-testid="remove-vein-map"
            @click="store.updateSkin({ customVeinTexture: null, veinHeightTexture: null, veinTextureType: 'normal' })">Retirar mapa personalizado</button>
        </section>
      </div>
      <div class="border-t border-slate-800 p-4">
        <button class="secondary-button w-full" @click="store.resetCategory(category)">↺ Restablecer {{ CATEGORY_LABELS[category].toLowerCase() }}</button>
      </div>
    </div>
  </aside>
  <VeinStudioModal v-if="showVeinStudio" @close="showVeinStudio = false" @applied="emit('veinsApplied')" />
</template>
