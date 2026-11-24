<script setup lang="ts">
import { computed } from 'vue';
import type { SliderControl } from '../config/anatomy';
import { useI18nStore } from '../stores/useI18nStore';

const props = defineProps<{ control: SliderControl; modelValue: number; id: string; disabled?: boolean }>();
const emit = defineEmits<{
  'update:modelValue': [value: number];
  'interaction-start': [];
  'interaction-end': [];
}>();

const { getControlLabel } = useI18nStore();

const progress = computed(() => (props.modelValue - props.control.min) / (props.control.max - props.control.min) * 100);
const precision = computed(() => props.control.step === 1 ? 0 : props.control.step === 0.1 ? 1 : 2);
const label = computed(() => getControlLabel(props.control.key) || props.control.label);

function handleInput(event: Event) {
  emit('interaction-start');
  emit('update:modelValue', (event.target as HTMLInputElement).valueAsNumber);
}
</script>

<template>
  <div class="space-y-3" :class="{ 'opacity-40': disabled }">
    <div class="flex items-center justify-between gap-3">
      <label :for="id" class="text-xs font-medium text-slate-700 dark:text-slate-300">{{ label }}</label>
      <output :for="id" class="rounded-md border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-950/60 px-2 py-1 font-mono text-xs text-indigo-600 dark:text-indigo-200 shadow-sm">
        {{ modelValue.toFixed(precision) }} <span class="text-slate-400 dark:text-slate-500">{{ control.unit }}</span>
      </output>
    </div>
    <input :id="id" type="range" :min="control.min" :max="control.max" :step="control.step"
      :value="modelValue" :disabled="disabled"
      :aria-valuetext="`${modelValue.toFixed(precision)} ${control.unit}`"
      :style="{ '--range-progress': `${progress}%` }"
      class="studio-range w-full"
      @input="handleInput"
      @pointerdown="emit('interaction-start')"
      @pointerup="emit('interaction-end')"
      @pointercancel="emit('interaction-end')"
      @touchstart="emit('interaction-start')"
      @touchend="emit('interaction-end')"
      @touchcancel="emit('interaction-end')" />
    <div class="flex justify-between font-mono text-[10px] text-slate-400 dark:text-slate-500" aria-hidden="true">
      <span>{{ control.min }} {{ control.unit }}</span><span>{{ control.max }} {{ control.unit }}</span>
    </div>
  </div>
</template>
