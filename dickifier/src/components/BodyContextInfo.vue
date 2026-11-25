<script setup lang="ts">
import { computed } from 'vue';
import type { BodyProfile } from '../types/dickifier';
import { BODY_REFERENCE, resolveBodyProfile } from '../utils/bodyProfile';
import { useI18nStore } from '../stores/useI18nStore';

const props = defineProps<{ profile?: BodyProfile | null; compact?: boolean }>();
const { t } = useI18nStore();
const metrics = computed(() => resolveBodyProfile(props.profile));
</script>

<template>
  <div class="space-y-1 text-[11px] leading-5 text-slate-600 dark:text-slate-400" data-testid="body-context-info">
    <p class="font-mono">
      {{ metrics.heightCm }} cm <span v-if="metrics.referenceHeight">({{ t('bodyContext.reference') }})</span>
      · {{ metrics.weightKg }} kg <span v-if="metrics.referenceWeight">({{ t('bodyContext.estimatedReference') }})</span>
    </p>
    <template v-if="!compact">
      <p>{{ t('bodyContext.disclaimer') }}</p>
      <p v-if="metrics.referenceHeight || metrics.referenceWeight">
        {{ t('bodyContext.referenceNote') }}
        <a :href="BODY_REFERENCE.heightSource" target="_blank" rel="noopener noreferrer" class="underline">NCD-RisC / OWID</a>
        · <a :href="BODY_REFERENCE.bmiSource" target="_blank" rel="noopener noreferrer" class="underline">NCD-RisC 2016</a>
      </p>
    </template>
  </div>
</template>
