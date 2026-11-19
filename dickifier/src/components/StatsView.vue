<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { CHART, gaussianChart, NORMAL_REFERENCES, normalQuantile, percentileOf } from '../utils/statistics';
import type { Measurement } from '../utils/statistics';

const { currentModel, percentileStats } = storeToRefs(useDickifierStore());
const metric = ref<Measurement>('length');
const reference = computed(() => NORMAL_REFERENCES[metric.value]);
const measurement = computed(() => currentModel.value.dimensions[metric.value]);
const percentile = computed(() => metric.value === 'length' ? percentileStats.value.lengthPercentile : percentileStats.value.girthPercentile);
const graph = computed(() => gaussianChart(reference.value, measurement.value));
const probe = ref<number | null>(null);
const probeGraph = computed(() => probe.value === null ? null : gaussianChart(reference.value, probe.value));
const probePercentile = computed(() => probe.value === null ? null : percentileOf(probe.value, reference.value));
const id = useId();
const format = (value: number, digits = 2) => value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const formatPercentile = (value: number) => value < 0.1 ? '<0,1' : value > 99.9 ? '>99,9' : format(value, 1);
const quantiles = [0.1, 0.5, 0.9].map((p) => ({
  p: p * 100,
  length: normalQuantile(p, NORMAL_REFERENCES.length),
  girth: normalQuantile(p, NORMAL_REFERENCES.girth),
}));
const summary = computed(() => `${reference.value.label} del modelo: ${format(measurement.value)} cm. Percentil aproximado ${formatPercentile(percentile.value)} de la distribución de referencia. El área coloreada representa la proporción por debajo de esta medida.`);
watch(metric, () => { probe.value = null; });

function explore(event: PointerEvent) {
  const svg = event.currentTarget as SVGSVGElement;
  const transform = svg.getScreenCTM();
  if (!transform) return;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
  const ratio = Math.max(0, Math.min(1, (point.x - CHART.left) / (CHART.right - CHART.left)));
  probe.value = graph.value.min + ratio * (graph.value.max - graph.value.min);
}

const myths = [
  {
    title: '«El promedio es de 18–20 cm»',
    verdict: 'No coincide con esta referencia clínica.',
    evidence: 'La revisión de Veale encontró una media de longitud erecta de 13,12 cm. La pornografía no es una muestra representativa: selección de intérpretes, perspectiva y encuadre pueden alterar la percepción. No permite asignar un percentil a todos los actores ni describir a la población.',
    source: 'Veale et al., BJU International (2015)', url: 'https://pubmed.ncbi.nlm.nih.gov/25487360/',
  },
  {
    title: '«Grower vs shower: el estado flácido lo predice todo»',
    verdict: 'La apariencia en reposo no permite predecir con precisión una erección individual.',
    evidence: 'Algunas personas cambian mucho de tamaño al pasar de flacidez a erección y otras menos. El frío, la temperatura, el estrés y el tono del sistema nervioso simpático también influyen en la retracción. Grower y shower son descripciones coloquiales, no diagnósticos ni categorías de calidad.',
    source: 'Cleveland Clinic · Erección y variación individual', url: 'https://my.clevelandclinic.org/health/articles/10036-erection',
  },
  {
    title: '«El tamaño define el placer»',
    verdict: 'El placer no se reduce a centímetros ni a la penetración.',
    evidence: 'La sensibilidad y las preferencias varían entre personas. El clítoris es una red de tejido eréctil y nervios con partes externas e internas; su estimulación puede ser importante para el placer. Comunicación, consentimiento y comodidad cuentan. No hay una profundidad universal de 4–5 cm que explique toda la sensibilidad vaginal.',
    source: 'Cleveland Clinic · Anatomía y función del clítoris', url: 'https://my.clevelandclinic.org/health/body/22823-clitoris',
  },
];
</script>

<template>
  <section class="space-y-6" aria-label="Distribuciones y evidencia científica">
    <article class="panel overflow-hidden" aria-labelledby="distribution-title">
      <div class="flex flex-wrap items-start justify-between gap-5 p-5 sm:p-8">
        <div>
          <p class="eyebrow text-indigo-300">01 / DISTRIBUCIÓN DE REFERENCIA</p>
          <h2 id="distribution-title" class="mt-3 text-2xl font-bold tracking-tight">Una campana, muchas anatomías.</h2>
          <p class="mt-3 max-w-2xl text-sm leading-7 text-slate-400">La posición de una medida no es una puntuación de salud ni de satisfacción. Explora los datos sin convertirlos en una meta.</p>
        </div>
        <fieldset class="flex gap-2">
          <legend class="sr-only">Medida de la distribución</legend>
          <label v-for="(item, key) in NORMAL_REFERENCES" :key="key" class="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-3 py-3 text-xs has-checked:border-indigo-400 has-checked:bg-indigo-500/15 has-checked:text-indigo-200">
            <input v-model="metric" type="radio" name="distribution-metric" :value="key" class="accent-indigo-500" />{{ item.label }}
          </label>
        </fieldset>
      </div>
      <div class="grid gap-3 border-y border-slate-800 bg-slate-950/40 px-5 py-5 sm:grid-cols-3 sm:px-8">
        <div><p class="eyebrow">MODELO ACTUAL / {{ reference.label }}</p><p class="mt-2 font-mono text-2xl text-slate-100">{{ format(measurement) }} <span class="text-xs text-slate-500">cm</span></p></div>
        <div><p class="eyebrow">PERCENTIL ACUMULADO</p><p class="mt-2 font-mono text-2xl text-emerald-300" data-testid="model-percentile">P{{ formatPercentile(percentile) }}</p></div>
        <div><p class="eyebrow">MODELO NORMAL · VEALE 2015</p><p class="mt-2 font-mono text-xs leading-7 text-slate-400">μ {{ format(reference.mean) }} cm · σ {{ format(reference.sd) }} cm<br />n = {{ reference.sample }} mediciones en erección</p></div>
      </div>
      <figure class="p-3 sm:p-6">
        <svg :viewBox="`0 0 ${CHART.width} ${CHART.height}`" class="block h-auto w-full" role="img"
          :aria-labelledby="`${id}-title ${id}-description`" data-testid="gaussian-chart"
          @pointermove="explore" @pointerleave="probe = null">
          <title :id="`${id}-title`">Distribución normal de {{ reference.label.toLowerCase() }} en erección</title>
          <desc :id="`${id}-description`">{{ summary }} Se muestra una ventana de menos cuatro a más cuatro desviaciones estándar. Hay un explorador de teclado debajo del gráfico.</desc>
          <defs>
            <linearGradient :id="`${id}-area`" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#6366f1" stop-opacity=".65" /><stop offset="100%" stop-color="#10b981" stop-opacity=".08" />
            </linearGradient>
          </defs>
          <text :x="CHART.left" y="24" fill="#94a3b8" class="text-[22px] sm:text-[11px]">Densidad (1/cm)</text>
          <path :d="graph.area" :fill="`url(#${id}-area)`" data-testid="gaussian-area" />
          <g v-for="tick in graph.ticks" :key="tick.sigma">
            <line :x1="tick.x" :x2="tick.x" :y1="CHART.top" :y2="CHART.baseline"
              :stroke="tick.sigma === 0 ? '#64748b' : '#263247'" stroke-dasharray="4 5" />
            <text :x="tick.x" :y="CHART.baseline + 22" text-anchor="middle" fill="#cbd5e1" class="text-[22px] sm:text-[12px]" font-family="var(--font-mono)">{{ format(tick.value) }}</text>
            <text :x="tick.x" :y="CHART.baseline + 44" text-anchor="middle" :fill="tick.sigma === 0 ? '#a5b4fc' : '#94a3b8'" class="text-[19px] sm:text-[11px]">{{ tick.sigma === 0 ? 'μ · P50' : `${tick.sigma > 0 ? '+' : '−'}${Math.abs(tick.sigma)}σ` }}</text>
          </g>
          <line :x1="CHART.left" :x2="CHART.right" :y1="CHART.baseline" :y2="CHART.baseline" stroke="#475569" />
          <path :d="graph.curve" fill="none" stroke="#818cf8" stroke-width="2.5" stroke-linejoin="round" data-testid="gaussian-curve" />
          <line :x1="graph.pinX" :x2="graph.pinX" y1="56" :y2="CHART.baseline" stroke="#6ee7b7" stroke-width="1.5" data-testid="model-pin" />
          <circle :cx="graph.pinX" :cy="graph.pinY" r="5" fill="#6ee7b7" stroke="#090d16" stroke-width="2" />
          <g :transform="`translate(${Math.max(166, Math.min(610, graph.pinX))}, 37)`" class="hidden sm:block">
            <rect x="-132" y="-15" width="264" height="28" rx="7" fill="#101c27" stroke="#10b981" stroke-opacity=".55" />
            <text text-anchor="middle" y="3" fill="#a7f3d0" font-size="11" font-family="var(--font-mono)">Modelo {{ format(measurement) }} cm · P{{ formatPercentile(percentile) }}{{ graph.outside ? ' · fuera' : '' }}</text>
          </g>
          <g v-if="probeGraph" aria-hidden="true">
            <line :x1="probeGraph.pinX" :x2="probeGraph.pinX" :y1="probeGraph.pinY" :y2="CHART.baseline" stroke="#cbd5e1" stroke-dasharray="3 3" />
            <circle :cx="probeGraph.pinX" :cy="probeGraph.pinY" r="4" fill="#cbd5e1" />
          </g>
          <text :x="CHART.right" y="336" text-anchor="end" fill="#94a3b8" class="text-[19px] sm:text-[11px]">{{ reference.label }} (cm)</text>
        </svg>
        <figcaption class="px-2 text-xs leading-6 text-slate-400">
          {{ summary }} {{ graph.outside ? 'El pin está limitado al borde porque la medida queda fuera de la ventana visible; el percentil se calcula con el valor real.' : '' }}
          <span class="mt-2 block text-slate-500">La curva teórica se extiende hasta ±∞. El dibujo muestra ±4σ y omite aproximadamente el 0,0063 % de masa total en ambas colas; la CDF incluye esas colas. Densidad no significa porcentaje en un punto.</span>
        </figcaption>
      </figure>
      <div class="mx-5 mb-5 rounded-xl border border-slate-800 bg-slate-950/40 p-4 sm:mx-8 sm:mb-8">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <label :for="`${id}-explore`" class="text-xs font-semibold text-slate-300">Explorar otra medida sin cambiar tu modelo</label>
          <output :for="`${id}-explore`" class="font-mono text-xs text-indigo-200" data-testid="chart-probe">{{ format(probe ?? measurement) }} cm · P{{ formatPercentile(probePercentile ?? percentile) }}</output>
        </div>
        <input :id="`${id}-explore`" type="range" :min="graph.min" :max="graph.max" step="0.01"
          :value="Math.max(graph.min, Math.min(graph.max, probe ?? measurement))" class="mt-4 block w-full accent-indigo-500"
          :aria-valuetext="`${format(Math.max(graph.min, Math.min(graph.max, probe ?? measurement)))} centímetros explorados; no modifica el modelo`"
          @input="probe = ($event.target as HTMLInputElement).valueAsNumber" />
        <button v-if="probe !== null" class="mt-3 text-xs text-indigo-300 underline underline-offset-4" @click="probe = null">Volver a la medida del modelo</button>
      </div>
    </article>

    <section aria-labelledby="quantiles-title">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="quantiles-title" class="text-lg font-bold">Tres puntos de referencia.</h2><span class="text-xs text-slate-500">Cuantiles del modelo normal, no objetivos</span></div>
      <div class="grid gap-4 md:grid-cols-3">
        <article v-for="quantile in quantiles" :key="quantile.p" class="panel p-5 sm:p-6">
          <p class="font-mono text-2xl" :class="quantile.p === 50 ? 'text-emerald-300' : 'text-indigo-300'">P{{ quantile.p }}</p>
          <p class="mt-2 text-xs leading-6 text-slate-400">{{ quantile.p }} % de la distribución queda por debajo.</p>
          <dl class="mt-5 space-y-3 text-xs">
            <div class="flex justify-between gap-2"><dt class="text-slate-400">Longitud</dt><dd class="font-mono text-slate-200">{{ format(quantile.length) }} cm</dd></div>
            <div class="flex justify-between gap-2"><dt class="text-slate-400">Perímetro</dt><dd class="font-mono text-slate-200">{{ format(quantile.girth) }} cm</dd></div>
          </dl>
          <p v-if="quantile.p === 50" class="mt-4 text-[10px] leading-6 text-slate-500">En una normal, media y mediana coinciden. No es una mediana mundial exacta medida.</p>
        </article>
      </div>
      <div class="panel mt-4 grid gap-4 p-5 sm:grid-cols-2" aria-label="Percentiles del modelo comparados">
        <p class="text-xs text-slate-400">Longitud del modelo <span class="ml-2 font-mono text-indigo-200">P{{ formatPercentile(percentileStats.lengthPercentile) }}</span></p>
        <p class="text-xs text-slate-400">Perímetro del modelo <span class="ml-2 font-mono text-emerald-200">P{{ formatPercentile(percentileStats.girthPercentile) }}</span></p>
      </div>
    </section>

    <article class="panel p-5 sm:p-8" aria-labelledby="myths-title">
      <p class="eyebrow text-indigo-300">02 / MITOS VS EVIDENCIA CIENTÍFICA</p>
      <h2 id="myths-title" class="mt-3 text-xl font-bold">La pantalla no es una muestra poblacional.</h2>
      <p class="mt-3 text-sm leading-7 text-slate-400">La pornografía es entretenimiento, no una guía clínica ni una referencia de cómo debe ser un cuerpo.</p>
      <div class="mt-6 space-y-3">
        <details v-for="(myth, index) in myths" :key="myth.title" class="rounded-xl border border-slate-800 p-4 sm:p-5">
          <summary class="cursor-pointer text-sm font-semibold text-slate-200"><span class="mr-3 font-mono text-xs text-indigo-400">0{{ index + 1 }}</span>{{ myth.title }}</summary>
          <p class="mt-4 text-sm font-medium text-emerald-200">{{ myth.verdict }}</p>
          <p class="mt-3 text-xs leading-7 text-slate-400">{{ myth.evidence }}</p>
          <a :href="myth.url" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-xs text-indigo-300 underline underline-offset-4">{{ myth.source }} ↗</a>
        </details>
      </div>
    </article>
    <aside class="panel p-5 text-xs leading-7 text-slate-400" aria-label="Método y limitaciones estadísticas">
      <h2 class="text-sm font-semibold text-slate-200">Qué calculamos, y qué no.</h2>
      <p class="mt-3 font-mono text-[11px] text-indigo-200">z = (x − μ) / σ · percentil ≈ 50 × [1 + erf(z / √2)]</p>
      <p class="mt-3">CDF y PDF se calculan en TypeScript, con una aproximación numérica de erf. El gráfico usa medidas erectas de Veale et al. (2015): 692 observaciones de longitud y 381 de perímetro, no 15.521 para cada una. Son referencias de estudios agrupados, no un censo representativo de todo el mundo; hay variación entre muestras y protocolos. La distribución normal es un modelo y sus extremos son especialmente inciertos.</p>
      <p class="mt-3">P10 o P90 no son umbrales de enfermedad. Si las comparaciones te generan ansiedad, puedes dejar de usarlas y comentarlo con un profesional.</p>
      <a href="https://pubmed.ncbi.nlm.nih.gov/25487360/" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-indigo-300 underline underline-offset-4">Veale et al. · BJU International · doi:10.1111/bju.13010 ↗</a>
    </aside>
  </section>
</template>
