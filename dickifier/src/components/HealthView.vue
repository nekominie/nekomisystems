<script setup lang="ts">
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { useI18nStore } from '../stores/useI18nStore';
import { assessCurvature, CONDOM_BANDS, fittingPosition, FITTING_SCALE } from '../utils/health';
import { ExternalLink } from 'lucide-vue-next';

const { currentModel, condomAdvice } = storeToRefs(useDickifierStore());
const i18nStore = useI18nStore();
const { t } = i18nStore;

const format = (value: number, digits = 1) =>
  value.toLocaleString(i18nStore.locale === 'es' ? 'es-ES' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const material = ref<'latex' | 'polyisoprene' | 'polyurethane'>('latex');

const materials = computed(() => [
  {
    id: 'latex' as const,
    label: t('health.materials.latex.label'),
    description: t('health.materials.latex.description'),
    lubricant: t('health.materials.latex.lubricant'),
    oilSafe: false,
  },
  {
    id: 'polyisoprene' as const,
    label: t('health.materials.polyisoprene.label'),
    description: t('health.materials.polyisoprene.description'),
    lubricant: t('health.materials.polyisoprene.lubricant'),
    oilSafe: false,
  },
  {
    id: 'polyurethane' as const,
    label: t('health.materials.polyurethane.label'),
    description: t('health.materials.polyurethane.description'),
    lubricant: t('health.materials.polyurethane.lubricant'),
    oilSafe: true,
  },
]);

const selectedMaterial = computed(() => materials.value.find((item) => item.id === material.value)!);
const marker = computed(() => fittingPosition(condomAdvice.value.nominalWidthMm));
const outsideScale = computed(() => condomAdvice.value.nominalWidthMm < FITTING_SCALE.min || condomAdvice.value.nominalWidthMm > FITTING_SCALE.max);

const safetyCards = computed(() => [
  { title: t('health.safetyCards.measure.title'), text: t('health.safetyCards.measure.text') },
  { title: t('health.safetyCards.slippage.title'), text: t('health.safetyCards.slippage.text') },
  { title: t('health.safetyCards.breakage.title'), text: t('health.safetyCards.breakage.text') },
  { title: t('health.safetyCards.air.title'), text: t('health.safetyCards.air.text') },
  { title: t('health.safetyCards.broken.title'), text: t('health.safetyCards.broken.text') },
]);

const symptoms = ref<string[]>([]);
const symptomOptions = computed(() => [
  { id: 'new', label: t('health.symptoms.new') },
  { id: 'pain', label: t('health.symptoms.pain') },
  { id: 'plaque', label: t('health.symptoms.plaque') },
  { id: 'difficulty', label: t('health.symptoms.difficulty') },
]);

const assessment = computed(() => assessCurvature(currentModel.value.curvature, symptoms.value.length > 0));

const directionLabels = computed<Record<string, string>>(() => ({
  straight: t('badge.directions.straight'),
  up: t('badge.directions.up'),
  down: t('badge.directions.down'),
  left: t('badge.directions.left'),
  right: t('badge.directions.right'),
}));

const ehs = ref<number | null>(null);
const ehsOptions = computed(() => [
  { grade: 1, text: t('health.ehsGrades.1') },
  { grade: 2, text: t('health.ehsGrades.2') },
  { grade: 3, text: t('health.ehsGrades.3') },
  { grade: 4, text: t('health.ehsGrades.4') },
]);

const prevention = ref<'heart' | 'sleep' | 'pelvic'>('heart');
const preventionCards = computed(() => [
  {
    id: 'heart' as const,
    label: t('health.prevention.heart.label'),
    title: t('health.prevention.heart.title'),
    text: t('health.prevention.heart.text'),
  },
  {
    id: 'sleep' as const,
    label: t('health.prevention.sleep.label'),
    title: t('health.prevention.sleep.title'),
    text: t('health.prevention.sleep.text'),
  },
  {
    id: 'pelvic' as const,
    label: t('health.prevention.pelvic.label'),
    title: t('health.prevention.pelvic.title'),
    text: t('health.prevention.pelvic.text'),
  },
]);

const preventionCard = computed(() => preventionCards.value.find((item) => item.id === prevention.value)!);
function clearAnswers() { symptoms.value = []; ehs.value = null; }
</script>

<template>
  <section class="space-y-6" aria-label="Suite educativa de salud sexual">
    <article class="panel overflow-hidden" aria-labelledby="fitting-title">
      <div class="grid gap-7 p-5 sm:p-8 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p class="eyebrow text-emerald-600 dark:text-emerald-300">{{ t('health.fittingLab') }}</p>
          <h2 id="fitting-title" class="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{{ t('health.fittingTitle') }}</h2>
          <p class="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-400">{{ t('health.fittingSubtitle') }}</p>
          <p class="mt-6 text-xs text-slate-600 dark:text-slate-400">{{ t('health.estimatedNominal') }}</p>
          <p class="mt-3 font-mono text-5xl tracking-tighter text-emerald-600 dark:text-emerald-300 sm:text-6xl" data-testid="nominal-width">{{ format(condomAdvice.nominalWidthMm) }}<span class="ml-2 text-lg text-slate-500">mm</span></p>
          <p class="mt-4 inline-block rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">{{ condomAdvice.sizeLabel }}</p>
          <dl class="mt-6 grid grid-cols-2 gap-3 text-xs">
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-3"><dt class="text-slate-500 dark:text-slate-400">{{ t('health.modelGirth') }}</dt><dd class="mt-2 font-mono font-medium text-slate-800 dark:text-slate-200">{{ format(currentModel.dimensions.girth) }} cm</dd></div>
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-3"><dt class="text-slate-500 dark:text-slate-400">{{ t('health.modelLength') }}</dt><dd class="mt-2 font-mono font-medium text-slate-800 dark:text-slate-200">{{ format(currentModel.dimensions.length) }} cm</dd></div>
          </dl>
          <p class="mt-4 text-xs leading-6 text-slate-600 dark:text-slate-400">{{ t('health.usableLengthNote', { length: format(currentModel.dimensions.length) }) }}</p>
        </div>
        <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 p-4 sm:p-6">
          <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">{{ t('health.nominalSpectrum') }}</h3>
          <p class="mt-2 text-xs leading-6 text-slate-500 dark:text-slate-400">{{ t('health.spectrumSubtitle') }}</p>
          <div class="px-3 pb-2 pt-16">
            <div class="relative h-4 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-200/80 dark:bg-slate-800/70" role="meter" aria-label="Ancho nominal en el espectro visual"
              :aria-valuemin="FITTING_SCALE.min" :aria-valuemax="FITTING_SCALE.max"
              :aria-valuenow="Math.max(FITTING_SCALE.min, Math.min(FITTING_SCALE.max, condomAdvice.nominalWidthMm))"
              :aria-valuetext="`${format(condomAdvice.nominalWidthMm)} mm${outsideScale ? ', fuera de la escala visual' : ''}`">
              <span v-for="(band, index) in CONDOM_BANDS" :key="band.label" class="absolute inset-y-0 rounded-sm"
                :class="['bg-indigo-400/60', 'bg-indigo-500/80', 'bg-emerald-500/65', 'bg-emerald-300/75'][index]"
                :style="{ left: `${fittingPosition(band.min)}%`, width: `${fittingPosition(band.max) - fittingPosition(band.min)}%` }" aria-hidden="true"></span>
              <span class="absolute -top-1.5 h-7 w-0.5 bg-indigo-950 dark:bg-white shadow-[0_0_12px_#a5b4fc]" :style="{ left: `${marker}%` }" data-testid="fitting-marker" aria-hidden="true">
                <span class="absolute bottom-10 whitespace-nowrap rounded-md border border-indigo-400/40 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-[10px] text-indigo-700 dark:text-indigo-200 shadow-md"
                  :style="{ transform: `translateX(-${marker}%)` }">{{ format(condomAdvice.nominalWidthMm) }} mm</span>
              </span>
            </div>
            <div class="mt-3 flex justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400"><span>45 mm</span><span>58 mm</span><span>71 mm</span></div>
          </div>
          <p v-if="outsideScale" class="mt-3 text-xs leading-6 text-amber-600 dark:text-amber-200">{{ t('health.scaleEdgeWarning') }}</p>
          <ul class="mt-5 grid grid-cols-2 gap-3">
            <li v-for="band in CONDOM_BANDS" :key="band.label" class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3">
              <p class="text-[10px] text-slate-500 dark:text-slate-400">{{ band.label }}</p><p class="mt-1 font-mono text-sm text-slate-800 dark:text-slate-200">{{ band.min }}–{{ band.max }} <span class="text-[10px] text-slate-500">mm</span></p>
            </li>
          </ul>
          <details class="mt-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-3 text-xs">
            <summary class="cursor-pointer font-medium text-indigo-600 dark:text-indigo-300">{{ t('health.viewFormula') }}</summary>
            <p class="mt-3 font-mono text-slate-700 dark:text-slate-300">(perímetro × 10 ÷ 2) × 0,88</p>
            <p class="mt-3 leading-6 text-slate-600 dark:text-slate-400">{{ condomAdvice.notes }}</p>
            <p class="mt-2 leading-6 text-slate-500 dark:text-slate-400">{{ t('health.formulaExplanation') }}</p>
          </details>
        </div>
      </div>
      <div class="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-8">
        <h3 class="text-sm font-semibold text-slate-900 dark:text-slate-100">{{ t('health.materialsTitle') }}</h3>
        <fieldset class="mt-4 flex flex-wrap gap-2">
          <legend class="sr-only">{{ t('health.materialLegend') }}</legend>
          <label v-for="item in materials" :key="item.id" class="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-3 text-xs text-slate-700 dark:text-slate-300 has-checked:border-indigo-500 has-checked:bg-indigo-50 dark:has-checked:bg-indigo-500/15 has-checked:text-indigo-700 dark:has-checked:text-indigo-200 transition">
            <input v-model="material" type="radio" name="condom-material" :value="item.id" class="accent-indigo-500" />{{ item.label }}
          </label>
        </fieldset>
        <p class="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">{{ selectedMaterial.description }}</p>
        <p class="mt-4 rounded-xl border px-4 py-3 text-xs leading-6" :class="selectedMaterial.oilSafe ? 'border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-800 dark:text-indigo-200' : 'border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-200'" role="status" data-testid="lubricant-advice">
          <strong>{{ selectedMaterial.oilSafe ? t('health.oilSafe') : t('health.oilUnsafe') }}</strong> {{ selectedMaterial.lubricant }}
        </p>
        <div class="mt-5 grid gap-3 md:grid-cols-2">
          <details v-for="card in safetyCards" :key="card.title" class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/30 p-4">
            <summary class="cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">{{ card.title }}</summary>
            <p class="mt-3 text-xs leading-7 text-slate-600 dark:text-slate-400">{{ card.text }}</p>
          </details>
        </div>
      </div>
    </article>

    <div class="grid items-start gap-6 xl:grid-cols-2">
      <article class="panel p-5 sm:p-8" aria-labelledby="curvature-title">
        <p class="eyebrow text-indigo-600 dark:text-indigo-300">{{ t('health.curvatureLab') }}</p>
        <h2 id="curvature-title" class="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">{{ t('health.shapeTitle') }}</h2>
        <p class="mt-3 text-xs leading-7 text-slate-600 dark:text-slate-400">{{ t('health.readingDisclaimer') }}</p>
        <p class="mt-5 font-mono text-3xl text-slate-900 dark:text-slate-100">{{ format(assessment.degrees, 0) }}° <span class="text-xs text-slate-500">/ {{ directionLabels[currentModel.curvature.direction] }}</span></p>
        <fieldset class="mt-6 space-y-3">
          <legend class="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-300">{{ t('health.symptomsQuestion') }}</legend>
          <label v-for="option in symptomOptions" :key="option.id" class="flex cursor-pointer items-start gap-3 text-xs leading-6 text-slate-700 dark:text-slate-400">
            <input v-model="symptoms" type="checkbox" :value="option.id" class="mt-1 size-4 shrink-0 accent-indigo-500" />{{ option.label }}
          </label>
        </fieldset>
        <div class="mt-6 rounded-xl border p-4" :class="assessment.recommended ? 'border-amber-500/30 bg-amber-50 dark:bg-amber-500/10' : 'border-indigo-500/25 bg-indigo-50 dark:bg-indigo-500/5'" role="status" data-testid="curvature-advice">
          <h3 class="text-sm font-semibold" :class="assessment.recommended ? 'text-amber-800 dark:text-amber-200' : 'text-indigo-800 dark:text-indigo-200'">{{ assessment.label }}</h3>
          <p class="mt-2 text-xs leading-7 text-slate-700 dark:text-slate-300">{{ assessment.message }}</p>
        </div>
        <details class="mt-5 text-xs">
          <summary class="cursor-pointer font-medium text-indigo-600 dark:text-indigo-300">{{ t('health.peyronieQuestion') }}</summary>
          <p class="mt-3 leading-7 text-slate-600 dark:text-slate-400">{{ t('health.peyronieExplanation') }}</p>
        </details>
        <p class="mt-5 text-xs leading-6 text-amber-700 dark:text-amber-200/90 font-medium">{{ t('health.emergencyWarning') }}</p>
      </article>

      <article class="panel p-5 sm:p-8" aria-labelledby="ehs-title">
        <p class="eyebrow text-indigo-600 dark:text-indigo-300">{{ t('health.ehsLab') }}</p>
        <h2 id="ehs-title" class="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">{{ t('health.ehsTitle') }}</h2>
        <p id="ehs-description" class="mt-3 text-xs leading-7 text-slate-600 dark:text-slate-400">{{ t('health.ehsSubtitle') }}</p>
        <fieldset class="mt-5 space-y-2" aria-describedby="ehs-description">
          <legend class="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-300">{{ t('health.ehsQuestion') }}</legend>
          <label v-for="option in ehsOptions" :key="option.grade" class="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 has-checked:border-indigo-500 has-checked:bg-indigo-50 dark:has-checked:bg-indigo-500/10 transition">
            <input v-model="ehs" type="radio" name="ehs-grade" :value="option.grade" class="accent-indigo-500" />
            <span class="font-mono text-lg text-indigo-600 dark:text-indigo-300 font-bold">{{ option.grade }}</span><span class="text-xs leading-6 text-slate-700 dark:text-slate-300">{{ option.text }}</span>
          </label>
          <label class="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 text-xs text-slate-600 dark:text-slate-400 has-checked:border-indigo-500 has-checked:bg-indigo-50 dark:has-checked:bg-indigo-500/10 transition">
            <input v-model="ehs" type="radio" name="ehs-grade" :value="0" class="accent-indigo-500" />{{ t('health.ehsGrades.0') }}
          </label>
        </fieldset>
        <p v-if="ehs !== null" class="mt-4 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 p-4 text-xs leading-7 text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-500/20" role="status" data-testid="ehs-result">
          {{ t('health.ehsResultPrefix', { grade: ehs }) }} {{ ehs < 3 ? t('health.ehsResultLow') : t('health.ehsResultHigh') }} {{ t('health.ehsResultSuffix') }}
        </p>
        <div class="mt-6 border-t border-slate-200 dark:border-slate-800 pt-5">
          <nav class="flex flex-wrap gap-2" :aria-label="t('health.preventionNavLabel')">
            <button v-for="card in preventionCards" :key="card.id" class="secondary-button" :aria-pressed="prevention === card.id" @click="prevention = card.id">{{ card.label }}</button>
          </nav>
          <h3 class="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">{{ preventionCard.title }}</h3><p class="mt-2 text-xs leading-7 text-slate-600 dark:text-slate-400">{{ preventionCard.text }}</p>
        </div>
      </article>
    </div>
    <div class="panel flex flex-wrap items-center justify-between gap-4 p-5">
      <p class="max-w-3xl text-xs leading-6 text-slate-600 dark:text-slate-400">{{ t('health.privacyNote') }}</p>
      <button class="secondary-button" @click="clearAnswers">{{ t('health.clearHealthAnswers') }}</button>
    </div>
    <aside class="space-y-3 text-xs leading-6 text-slate-500 dark:text-slate-400" aria-label="Fuentes de salud">
      <p>{{ t('health.externalSources') }}</p>
      <p class="flex flex-wrap gap-x-5 gap-y-2">
        <a class="text-indigo-600 dark:text-indigo-300 underline underline-offset-4 inline-flex items-center" href="https://www.nhs.uk/contraception/methods-of-contraception/condoms/" target="_blank" rel="noopener noreferrer">NHS · Uso del preservativo <ExternalLink class="size-3 ml-1 opacity-70" /></a>
        <a class="text-indigo-600 dark:text-indigo-300 underline underline-offset-4 inline-flex items-center" href="https://www.nhsinform.scot/healthy-living/contraception/condoms/" target="_blank" rel="noopener noreferrer">NHS inform · Materiales y lubricantes <ExternalLink class="size-3 ml-1 opacity-70" /></a>
        <a class="text-indigo-600 dark:text-indigo-300 underline underline-offset-4 inline-flex items-center" href="https://www.niddk.nih.gov/health-information/urologic-diseases/penile-curvature-peyronies-disease" target="_blank" rel="noopener noreferrer">NIDDK · Peyronie <ExternalLink class="size-3 ml-1 opacity-70" /></a>
        <a class="text-indigo-600 dark:text-indigo-300 underline underline-offset-4 inline-flex items-center" href="https://pubmed.ncbi.nlm.nih.gov/17888069/" target="_blank" rel="noopener noreferrer">Mulhall et al. · Validación EHS <ExternalLink class="size-3 ml-1 opacity-70" /></a>
        <a class="text-indigo-600 dark:text-indigo-300 underline underline-offset-4 inline-flex items-center" href="https://www.niddk.nih.gov/health-information/urologic-diseases/erectile-dysfunction/symptoms-causes" target="_blank" rel="noopener noreferrer">NIDDK · Función eréctil <ExternalLink class="size-3 ml-1 opacity-70" /></a>
      </p>
    </aside>
  </section>
</template>
