<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useI18nStore } from '../stores/useI18nStore';
import { CHART, gaussianChart, NORMAL_REFERENCES, normalQuantile, percentileOf } from '../utils/statistics';
import type { Measurement } from '../utils/statistics';
import { ExternalLink } from 'lucide-vue-next';

const { currentModel, percentileStats } = storeToRefs(useDickifierStore());
const i18nStore = useI18nStore();
const { t, tm } = i18nStore;

const metric = ref<Measurement>('length');
const reference = computed(() => NORMAL_REFERENCES[metric.value]);
const measurement = computed(() => currentModel.value.dimensions[metric.value]);
const percentile = computed(() => metric.value === 'length' ? percentileStats.value.lengthPercentile : percentileStats.value.girthPercentile);
const graph = computed(() => gaussianChart(reference.value, measurement.value));
const probe = ref<number | null>(null);
const probeGraph = computed(() => probe.value === null ? null : gaussianChart(reference.value, probe.value));
const probePercentile = computed(() => probe.value === null ? null : percentileOf(probe.value, reference.value));
const id = useId();

const format = (value: number, digits = 2) =>
  value.toLocaleString(i18nStore.locale === 'es' ? 'es-ES' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const formatPercentile = (value: number) => (value < 0.1 ? '<0,1' : value > 99.9 ? '>99,9' : format(value, 1));

const quantiles = computed(() =>
  [0.1, 0.5, 0.9].map((p) => ({
    p: p * 100,
    length: normalQuantile(p, NORMAL_REFERENCES.length),
    girth: normalQuantile(p, NORMAL_REFERENCES.girth),
  }))
);

const referenceLabel = computed(() => (metric.value === 'length' ? t('badge.length') : t('badge.girth')));

const summary = computed(() =>
  t('stats.modelSummary', {
    label: referenceLabel.value,
    value: format(measurement.value),
    percentile: formatPercentile(percentile.value),
  })
);

watch(metric, () => { probe.value = null; });

function explore(event: PointerEvent) {
  const svg = event.currentTarget as SVGSVGElement;
  const transform = svg.getScreenCTM();
  if (!transform) return;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
  const ratio = Math.max(0, Math.min(1, (point.x - CHART.left) / (CHART.right - CHART.left)));
  probe.value = graph.value.min + ratio * (graph.value.max - graph.value.min);
}

const myths = computed(() =>
  tm<{ title: string; verdict: string; evidence: string; source: string; url: string }[]>('stats.mythsList') || []
);
</script>

<template>
  <section class="space-y-6" aria-label="Distribuciones y evidencia científica">
    <article class="panel overflow-hidden" aria-labelledby="distribution-title">
      <div class="flex flex-wrap items-start justify-between gap-5 p-5 sm:p-8">
        <div>
          <p class="eyebrow text-indigo-600 dark:text-indigo-300">{{ t('stats.refDistribution') }}</p>
          <h2 id="distribution-title" class="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{{ t('stats.distributionTitle') }}</h2>
          <p class="mt-3 max-w-2xl text-sm leading-7 text-slate-600 dark:text-slate-400">{{ t('stats.distributionSubtitle') }}</p>
        </div>
        <fieldset class="flex gap-2">
          <legend class="sr-only">{{ t('stats.refDistribution') }}</legend>
          <label v-for="(item, key) in NORMAL_REFERENCES" :key="key" class="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-3 text-xs text-slate-700 dark:text-slate-300 has-checked:border-indigo-500 has-checked:bg-indigo-50 dark:has-checked:bg-indigo-500/15 has-checked:text-indigo-700 dark:has-checked:text-indigo-200 transition">
            <input v-model="metric" type="radio" name="distribution-metric" :value="key" class="accent-indigo-500" />{{ key === 'length' ? t('badge.length') : t('badge.girth') }}
          </label>
        </fieldset>
      </div>
      <div class="grid gap-3 border-y border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 px-5 py-5 sm:grid-cols-3 sm:px-8">
        <div><p class="eyebrow text-slate-500 dark:text-slate-400">{{ t('stats.currentModelMetric', { metric: referenceLabel.toUpperCase() }) }}</p><p class="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">{{ format(measurement) }} <span class="text-xs font-normal text-slate-500">cm</span></p></div>
        <div><p class="eyebrow text-slate-500 dark:text-slate-400">{{ t('stats.cumulativePercentile') }}</p><p class="mt-2 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-300" data-testid="model-percentile">P{{ formatPercentile(percentile) }}</p></div>
        <div><p class="eyebrow text-slate-500 dark:text-slate-400">{{ t('stats.vealeStudy') }}</p><p class="mt-2 font-mono text-xs leading-7 text-slate-600 dark:text-slate-400">μ {{ format(reference.mean) }} cm · σ {{ format(reference.sd) }} cm<br />n = {{ reference.sample }} {{ t('stats.measurementsSample') }}</p></div>
      </div>
      <figure class="p-3 sm:p-6">
        <svg :viewBox="`0 0 ${CHART.width} ${CHART.height}`" class="block h-auto w-full" role="img"
          :aria-labelledby="`${id}-title ${id}-description`" data-testid="gaussian-chart"
          @pointermove="explore" @pointerleave="probe = null">
          <title :id="`${id}-title`">Distribución normal de {{ referenceLabel.toLowerCase() }} en erección</title>
          <desc :id="`${id}-description`">{{ summary }} Se muestra una ventana de menos cuatro a más cuatro desviaciones estándar. Hay un explorador de teclado debajo del gráfico.</desc>
          <defs>
            <linearGradient :id="`${id}-area`" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#6366f1" stop-opacity=".65" /><stop offset="100%" stop-color="#10b981" stop-opacity=".08" />
            </linearGradient>
          </defs>
          <text :x="CHART.left" y="24" fill="currentColor" class="text-[22px] sm:text-[11px] text-slate-600 dark:text-slate-400">{{ t('stats.density') }}</text>
          <path :d="graph.area" :fill="`url(#${id}-area)`" data-testid="gaussian-area" />
          <g v-for="tick in graph.ticks" :key="tick.sigma">
            <line :x1="tick.x" :x2="tick.x" :y1="CHART.top" :y2="CHART.baseline"
              :stroke="tick.sigma === 0 ? '#64748b' : '#94a3b8'" stroke-opacity="0.4" stroke-dasharray="4 5" />
            <text :x="tick.x" :y="CHART.baseline + 22" text-anchor="middle" fill="currentColor" class="text-[22px] sm:text-[12px] text-slate-700 dark:text-slate-300 font-mono">{{ format(tick.value) }}</text>
            <text :x="tick.x" :y="CHART.baseline + 44" text-anchor="middle" :fill="tick.sigma === 0 ? '#6366f1' : '#64748b'" class="text-[19px] sm:text-[11px] font-semibold">{{ tick.sigma === 0 ? t('stats.meanLabel') : `${tick.sigma > 0 ? '+' : '−'}${Math.abs(tick.sigma)}σ` }}</text>
          </g>
          <line :x1="CHART.left" :x2="CHART.right" :y1="CHART.baseline" :y2="CHART.baseline" stroke="#94a3b8" stroke-opacity="0.6" />
          <path :d="graph.curve" fill="none" stroke="#6366f1" stroke-width="2.5" stroke-linejoin="round" data-testid="gaussian-curve" />
          <line :x1="graph.pinX" :x2="graph.pinX" y1="56" :y2="CHART.baseline" stroke="#10b981" stroke-width="1.5" data-testid="model-pin" />
          <circle :cx="graph.pinX" :cy="graph.pinY" r="5" fill="#10b981" stroke="#ffffff" stroke-width="2" />
          <g :transform="`translate(${Math.max(166, Math.min(610, graph.pinX))}, 37)`" class="hidden sm:block">
            <rect x="-132" y="-15" width="264" height="28" rx="7" fill="#0f172a" stroke="#10b981" stroke-opacity=".75" />
            <text text-anchor="middle" y="3" fill="#a7f3d0" font-size="11" font-family="var(--font-mono)">Modelo {{ format(measurement) }} cm · P{{ formatPercentile(percentile) }}{{ graph.outside ? t('stats.outsideRange') : '' }}</text>
          </g>
          <g v-if="probeGraph" aria-hidden="true">
            <line :x1="probeGraph.pinX" :x2="probeGraph.pinX" :y1="probeGraph.pinY" :y2="CHART.baseline" stroke="#64748b" stroke-dasharray="3 3" />
            <circle :cx="probeGraph.pinX" :cy="probeGraph.pinY" r="4" fill="#64748b" />
          </g>
          <text :x="CHART.right" y="336" text-anchor="end" fill="currentColor" class="text-[19px] sm:text-[11px] text-slate-600 dark:text-slate-400 font-medium">{{ referenceLabel }} (cm)</text>
        </svg>
        <figcaption class="px-2 text-xs leading-6 text-slate-600 dark:text-slate-400">
          {{ summary }} {{ graph.outside ? t('stats.outsideLegend') : '' }}
          <span class="mt-2 block text-slate-500 dark:text-slate-400">{{ t('stats.tailNote') }}</span>
        </figcaption>
      </figure>
      <div class="mx-5 mb-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-4 sm:mx-8 sm:mb-8">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <label :for="`${id}-explore`" class="text-xs font-semibold text-slate-700 dark:text-slate-300">{{ t('stats.exploreTitle') }}</label>
          <output :for="`${id}-explore`" class="font-mono text-xs font-medium text-indigo-700 dark:text-indigo-200" data-testid="chart-probe">{{ format(probe ?? measurement) }} cm · P{{ formatPercentile(probePercentile ?? percentile) }}</output>
        </div>
        <input :id="`${id}-explore`" type="range" :min="graph.min" :max="graph.max" step="0.01"
          :value="Math.max(graph.min, Math.min(graph.max, probe ?? measurement))" class="mt-4 block w-full accent-indigo-500"
          :aria-valuetext="`${format(Math.max(graph.min, Math.min(graph.max, probe ?? measurement)))} centímetros explorados; no modifica el modelo`"
          @input="probe = ($event.target as HTMLInputElement).valueAsNumber" />
        <button v-if="probe !== null" class="mt-3 text-xs text-indigo-600 dark:text-indigo-300 underline underline-offset-4" @click="probe = null">{{ t('stats.resetExplore') }}</button>
      </div>
    </article>

    <section aria-labelledby="quantiles-title">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="quantiles-title" class="text-lg font-bold text-slate-900 dark:text-slate-100">{{ t('stats.quantilesTitle') }}</h2>
        <span class="text-xs text-slate-500 dark:text-slate-400">{{ t('stats.quantilesSubtitle') }}</span>
      </div>
      <div class="grid gap-4 md:grid-cols-3">
        <article v-for="quantile in quantiles" :key="quantile.p" class="panel p-5 sm:p-6">
          <p class="font-mono text-2xl font-bold" :class="quantile.p === 50 ? 'text-emerald-600 dark:text-emerald-300' : 'text-indigo-600 dark:text-indigo-300'">P{{ quantile.p }}</p>
          <p class="mt-2 text-xs leading-6 text-slate-600 dark:text-slate-400">{{ t('stats.percentBelow', { p: quantile.p }) }}</p>
          <dl class="mt-5 space-y-3 text-xs">
            <div class="flex justify-between gap-2"><dt class="text-slate-500 dark:text-slate-400">{{ t('badge.length') }}</dt><dd class="font-mono font-medium text-slate-800 dark:text-slate-200">{{ format(quantile.length) }} cm</dd></div>
            <div class="flex justify-between gap-2"><dt class="text-slate-500 dark:text-slate-400">{{ t('badge.girth') }}</dt><dd class="font-mono font-medium text-slate-800 dark:text-slate-200">{{ format(quantile.girth) }} cm</dd></div>
          </dl>
          <p v-if="quantile.p === 50" class="mt-4 text-[10px] leading-6 text-slate-500 dark:text-slate-400">{{ t('stats.medianNote') }}</p>
        </article>
      </div>
      <div class="panel mt-4 grid gap-4 p-5 sm:grid-cols-2" :aria-label="t('stats.modelPercentiles')">
        <p class="text-xs text-slate-600 dark:text-slate-400">{{ t('stats.modelLengthPercentile') }} <span class="ml-2 font-mono font-semibold text-indigo-700 dark:text-indigo-200">P{{ formatPercentile(percentileStats.lengthPercentile) }}</span></p>
        <p class="text-xs text-slate-600 dark:text-slate-400">{{ t('stats.modelGirthPercentile') }} <span class="ml-2 font-mono font-semibold text-emerald-700 dark:text-emerald-200">P{{ formatPercentile(percentileStats.girthPercentile) }}</span></p>
      </div>
    </section>

    <article class="panel p-5 sm:p-8" aria-labelledby="myths-title">
      <p class="eyebrow text-indigo-600 dark:text-indigo-300">{{ t('stats.mythsEyebrow') }}</p>
      <h2 id="myths-title" class="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">{{ t('stats.mythsTitle') }}</h2>
      <p class="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-400">{{ t('stats.mythsSubtitle') }}</p>
      <div class="mt-6 space-y-3">
        <details v-for="(myth, index) in myths" :key="myth.title" class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-4 sm:p-5">
          <summary class="cursor-pointer text-sm font-semibold text-slate-800 dark:text-slate-200"><span class="mr-3 font-mono text-xs text-indigo-600 dark:text-indigo-400">0{{ index + 1 }}</span>{{ myth.title }}</summary>
          <p class="mt-4 text-sm font-medium text-emerald-700 dark:text-emerald-200">{{ myth.verdict }}</p>
          <p class="mt-3 text-xs leading-7 text-slate-600 dark:text-slate-400">{{ myth.evidence }}</p>
          <a :href="myth.url" target="_blank" rel="noopener noreferrer" class="mt-3 inline-flex items-center text-xs text-indigo-600 dark:text-indigo-300 underline underline-offset-4">
            <span>{{ myth.source }}</span>
            <ExternalLink class="size-3 ml-1 opacity-70" />
          </a>
        </details>
      </div>
    </article>
    <aside class="panel p-5 text-xs leading-7 text-slate-600 dark:text-slate-400" aria-label="Método y limitaciones estadísticas">
      <h2 class="text-sm font-semibold text-slate-900 dark:text-slate-200">{{ t('stats.methodTitle') }}</h2>
      <p class="mt-3 font-mono text-[11px] text-indigo-700 dark:text-indigo-200">{{ t('stats.methodFormula') }}</p>
      <p class="mt-3">{{ t('stats.methodExplanation') }}</p>
      <p class="mt-3">{{ t('stats.methodAnxiety') }}</p>
      <a href="https://pubmed.ncbi.nlm.nih.gov/25487360/" target="_blank" rel="noopener noreferrer" class="mt-3 inline-flex items-center text-indigo-600 dark:text-indigo-300 underline underline-offset-4">
        <span>Veale et al. · BJU International · doi:10.1111/bju.13010</span>
        <ExternalLink class="size-3 ml-1 opacity-70" />
      </a>
    </aside>
  </section>
</template>
