<script setup lang="ts">
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import AnatomySlider from './AnatomySlider.vue';
import BodyProfilePanel from './BodyProfilePanel.vue';
import VeinStudioModal from './VeinStudioModal.vue';
import { CATEGORY_CONTROLS, CATEGORY_LABELS, SKIN_TONE_PRESETS, type SkinTonePreset } from '../config/anatomy';
import { getFocusZoneForControl, type AnatomyCategory, type AnatomyCurvature, type FocusZone } from '../types/dickifier';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useI18nStore } from '../stores/useI18nStore';
import { Palette, RotateCcw } from 'lucide-vue-next';

const store = useDickifierStore();
const i18nStore = useI18nStore();
const { t, getCategoryLabel } = i18nStore;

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

const directions = computed<{ value: AnatomyCurvature['direction']; label: string }[]>(() => [
  { value: 'straight', label: t('badge.directions.straight') },
  { value: 'up', label: t('badge.directions.up') },
  { value: 'down', label: t('badge.directions.down') },
  { value: 'left', label: t('badge.directions.left') },
  { value: 'right', label: t('badge.directions.right') },
]);

function isSkinPresetActive(preset: SkinTonePreset) {
  const skin = currentModel.value.skin;
  return skin.toneHex.toLowerCase() === preset.toneHex.toLowerCase()
    && skin.glansColorHex.toLowerCase() === preset.glansColorHex.toLowerCase();
}

function applySkinPreset(preset: SkinTonePreset) {
  onInteractionStart('toneHex');
  store.updateSkin({ toneHex: preset.toneHex, glansColorHex: preset.glansColorHex });
  onInteractionEnd();
}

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
  <aside class="panel self-start overflow-hidden" :aria-label="t('inspector.title')">
    <button class="flex w-full items-center justify-between gap-4 p-5 text-left"
      :aria-expanded="!collapsed" aria-controls="anatomy-controls" @click="collapsed = !collapsed">
      <span>
        <span class="eyebrow">{{ t('inspector.parameters') }}</span>
        <span class="mt-1 block text-sm font-bold text-slate-800 dark:text-slate-100">{{ t('inspector.title') }}</span>
      </span>
      <span class="text-slate-400" aria-hidden="true">{{ collapsed ? '+' : '−' }}</span>
    </button>
    <div v-show="!collapsed" id="anatomy-controls">
      <nav class="flex flex-wrap gap-1 border-y border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-2" aria-label="Categorías del inspector">
        <button v-for="item in categories" :key="item" class="category-button" :aria-pressed="category === item"
          @click="selectCategory(item)">{{ getCategoryLabel(item) }}</button>
      </nav>
      <div class="space-y-6 p-5">
        <p v-if="category === 'dimensions'" class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {{ t('inspector.dimensionsNote') }}
        </p>
        <BodyProfilePanel v-if="category === 'dimensions'" />
        <label v-if="category === 'curvature'" class="block space-y-2 text-xs text-slate-700 dark:text-slate-300">
          <span>{{ t('inspector.curvatureDirection') }}</span>
          <select :value="currentModel.curvature.direction" class="field w-full"
            @focus="onInteractionStart('direction')"
            @change="updateDirection"
            @blur="onInteractionEnd">
            <option v-for="direction in directions" :key="direction.value" :value="direction.value">{{ direction.label }}</option>
          </select>
        </label>
        <template v-if="category === 'foreskin'">
          <label class="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
            {{ t('inspector.circumcisedYes') }}
            <input type="checkbox" class="size-4 accent-indigo-500" :checked="currentModel.foreskin.isCircumcised"
              @focus="onInteractionStart('isCircumcised')"
              @change="onInteractionStart('isCircumcised'); store.updateForeskin({ isCircumcised: ($event.target as HTMLInputElement).checked }); onInteractionEnd()"
              @blur="onInteractionEnd" />
          </label>
          <p class="text-xs leading-relaxed text-slate-500 dark:text-slate-400">La cobertura va de retraído (0) a cubierto (1). En modelos circuncidados permanece en 0.</p>
        </template>
        <div v-if="category === 'skin'" class="space-y-4">
          <div class="space-y-2">
            <span class="block text-xs text-slate-700 dark:text-slate-300">{{ t('inspector.skinPresets') }}</span>
            <div class="flex flex-wrap gap-2.5" role="group" :aria-label="t('inspector.skinPresets')">
              <button
                v-for="preset in SKIN_TONE_PRESETS"
                :key="preset.id"
                type="button"
                class="relative size-8 rounded-full border border-slate-300 dark:border-slate-700 transition hover:scale-105 focus:outline-none"
                :class="isSkinPresetActive(preset) ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900' : ''"
                :style="{ backgroundColor: preset.toneHex }"
                :title="i18nStore.locale === 'es' ? preset.labelEs : preset.labelEn"
                :aria-label="i18nStore.locale === 'es' ? preset.labelEs : preset.labelEn"
                :aria-pressed="isSkinPresetActive(preset)"
                @click="applySkinPreset(preset)"
              >
                <span
                  class="absolute bottom-0.5 right-0.5 size-2.5 rounded-full border border-white/80 dark:border-slate-950/80 shadow-xs"
                  :style="{ backgroundColor: preset.glansColorHex }"
                  aria-hidden="true"
                ></span>
              </button>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <label class="space-y-2 text-xs text-slate-700 dark:text-slate-300">{{ t('inspector.skinTone') }}
              <input type="color" :value="currentModel.skin.toneHex" class="color-input"
                @focus="onInteractionStart('toneHex')"
                @input="onInteractionStart('toneHex'); store.updateSkin({ toneHex: ($event.target as HTMLInputElement).value })"
                @blur="onInteractionEnd" />
            </label>
            <label class="space-y-2 text-xs text-slate-700 dark:text-slate-300">{{ t('inspector.glansColor') }}
              <input type="color" :value="currentModel.skin.glansColorHex" class="color-input"
                @focus="onInteractionStart('glansColorHex')"
                @input="onInteractionStart('glansColorHex'); store.updateSkin({ glansColorHex: ($event.target as HTMLInputElement).value })"
                @blur="onInteractionEnd" />
            </label>
          </div>
        </div>
        <AnatomySlider v-for="control in controls" :id="`${category}-${control.key}`" :key="`${category}-${control.key}`"
          :control="control" :model-value="Number(values[control.key])"
          :disabled="(category === 'foreskin' && currentModel.foreskin.isCircumcised)
            || (category === 'curvature' && control.key === 'degrees' && currentModel.curvature.direction === 'straight')
            || (category === 'curvature' && control.key === 'curveOrigin' && currentModel.curvature.direction === 'straight' && currentModel.curvature.erectionAngle === 90)"
          @update:model-value="updateSlider(control.key, $event)"
          @interaction-start="onInteractionStart(control.key)"
          @interaction-end="onInteractionEnd" />
        <p v-if="category === 'glans'" class="text-xs leading-relaxed text-slate-400 dark:text-slate-500">{{ t('inspector.glansNote') }}</p>
        <section v-if="category === 'skin'" class="space-y-5 rounded-xl border border-indigo-400/30 bg-indigo-500/5 p-4" aria-label="Vascularización y venas">
          <div>
            <h3 class="text-sm font-semibold text-indigo-700 dark:text-indigo-200">{{ t('inspector.veinStudio') }}</h3>
            <p class="mt-2 text-xs leading-6 text-slate-500 dark:text-slate-400">Diseña la superficie con trazos o patrones vasculares ilustrativos.</p>
          </div>
          <button class="primary-button w-full gap-1.5" data-testid="open-vein-studio" @click="showVeinStudio = true">
            <Palette class="size-4" />
            <span>{{ t('inspector.advancedVeinEditor') }}</span>
          </button>
          <AnatomySlider v-for="control in veinControls" :id="`skin-${control.key}`" :key="control.key" :control="control"
            :model-value="Number(values[control.key])"
            @update:model-value="updateSlider(control.key, $event)"
            @interaction-start="onInteractionStart(control.key)"
            @interaction-end="onInteractionEnd" />
          <p class="text-[10px] leading-6 text-slate-500">Con mapa personalizado, relieve y suavizado fino modulan normalScale sin regenerar la malla. El difuminado de bordes real se ajusta dentro del diseñador.</p>
          <button v-if="currentModel.skin.customVeinTexture" class="secondary-button w-full text-rose-500 dark:text-rose-300" data-testid="remove-vein-map"
            @click="store.updateSkin({ customVeinTexture: null, veinHeightTexture: null, veinTextureType: 'normal' })">Retirar mapa personalizado</button>
        </section>
      </div>
      <div class="border-t border-slate-200 dark:border-slate-800 p-4">
        <button class="secondary-button w-full gap-1.5" @click="store.resetCategory(category)">
          <RotateCcw class="size-3.5" />
          <span>{{ t('inspector.reset') }}</span>
        </button>
      </div>
    </div>
  </aside>
  <VeinStudioModal v-if="showVeinStudio" @close="showVeinStudio = false" @applied="emit('veinsApplied')" />
</template>
