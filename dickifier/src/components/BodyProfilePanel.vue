<script setup lang="ts">
import { useDickifierStore } from '../stores/useDickifierStore';
import { useI18nStore } from '../stores/useI18nStore';
import { BODY_LIMITS, BODY_REFERENCE } from '../utils/bodyProfile';
import type { BodyProfile } from '../types/dickifier';
import BodyContextInfo from './BodyContextInfo.vue';

const store = useDickifierStore();
const { t } = useI18nStore();
const keys = ['heightCm', 'weightKg'] as const;
function update(key: keyof BodyProfile, event: Event) {
  const input = event.target as HTMLInputElement;
  if (!input.checkValidity()) { input.reportValidity(); return; }
  store.updateBodyProfile({ [key]: input.value === '' ? null : input.valueAsNumber });
}
</script>

<template>
  <section class="space-y-3 rounded-xl border border-indigo-400/30 bg-indigo-500/5 p-4" :aria-label="t('bodyContext.measurements')">
    <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">{{ t('bodyContext.measurements') }}</h3>
    <div class="grid grid-cols-2 gap-3">
      <label v-for="key in keys" :key="key" class="space-y-1 text-xs text-slate-600 dark:text-slate-300">
        <span>{{ t(`bodyContext.${key}`) }} ({{ key === 'heightCm' ? 'cm' : 'kg' }})</span>
        <input type="number" step="0.1" :min="BODY_LIMITS[key].min" :max="BODY_LIMITS[key].max"
          :value="store.currentModel.bodyProfile?.[key] ?? ''" :placeholder="String(BODY_REFERENCE[key])"
          :data-testid="`body-${key}`" class="field block w-full min-w-0" @change="update(key, $event)" />
      </label>
    </div>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="secondary-button text-xs" :aria-pressed="store.showBodyContext" data-testid="inspector-body-toggle"
        @click="store.showBodyContext = !store.showBodyContext">{{ t('bodyContext.toggle') }}</button>
      <button type="button" class="secondary-button text-xs" @click="store.updateBodyProfile({ heightCm: null, weightKg: null })">
        {{ t('bodyContext.useReference') }}
      </button>
    </div>
    <p class="text-[10px] text-slate-500">{{ t('bodyContext.optional') }}</p>
    <BodyContextInfo :profile="store.currentModel.bodyProfile" />
  </section>
</template>
