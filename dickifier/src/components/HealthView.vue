<script setup lang="ts">
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useDickifierStore } from '../stores/useDickifierStore';
import { assessCurvature, CONDOM_BANDS, fittingPosition, FITTING_SCALE } from '../utils/health';

const { currentModel, condomAdvice } = storeToRefs(useDickifierStore());
const format = (value: number, digits = 1) => value.toLocaleString('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const material = ref<'latex' | 'polyisoprene' | 'polyurethane'>('latex');
const materials = [
  { id: 'latex', label: 'Látex natural', description: 'Elástico y de uso común. No utilizar si existe alergia al látex.',
    lubricant: 'Agua o silicona. El aceite puede deteriorar el látex y favorecer la rotura.', oilSafe: false },
  { id: 'polyisoprene', label: 'Poliisopreno', description: 'Sintético, flexible y sin las proteínas del látex natural. La sensación y los aditivos varían según el producto; no excluye toda reacción alérgica.',
    lubricant: 'Agua o silicona. También se daña con aceites: sin látex no significa compatible con aceite.', oilSafe: false },
  { id: 'polyurethane', label: 'Poliuretano', description: 'Alternativa sin látex natural, menos elástica. El espesor y la resistencia dependen del producto, no se garantizan por el material.',
    lubricant: 'Puede ser compatible con lubricantes oleosos. Comprueba siempre el envase del preservativo y del lubricante.', oilSafe: true },
] as const;
const selectedMaterial = computed(() => materials.find((item) => item.id === material.value)!);
const marker = computed(() => fittingPosition(condomAdvice.value.nominalWidthMm));
const outsideScale = computed(() => condomAdvice.value.nominalWidthMm < FITTING_SCALE.min || condomAdvice.value.nominalWidthMm > FITTING_SCALE.max);
const safetyCards = [
  { title: 'Medir y comprobar antes de usar', text: 'Mide en erección: longitud por la cara superior desde el pubis hasta la punta, y perímetro con cinta flexible sin comprimir. Usa un preservativo nuevo en cada relación; revisa caducidad, integridad del envase y marcado de conformidad aplicable. Guárdalo lejos del calor y objetos cortantes.' },
  { title: 'Evitar el deslizamiento', text: 'Una talla demasiado holgada puede deslizarse. Comprueba el ajuste y desenrolla hasta la base. Tras eyacular, sujeta la base al retirarte antes de perder la erección. La talla no es la única causa de deslizamiento.' },
  { title: 'Evitar presión excesiva y roturas', text: 'No fuerces un preservativo que duele, comprime o cuesta desenrollar: prueba otra talla. La fricción, el lubricante incompatible, el calor y los daños del envase también pueden causar roturas. No utilices dos preservativos a la vez.' },
  { title: 'Expulsar el aire del depósito', text: 'Antes del contacto genital, abre el envase sin dientes ni objetos cortantes. Pellizca el depósito para sacar el aire y dejar espacio según las instrucciones; colócalo sobre el pene erecto y desenrolla hasta la base. Si está al revés, utiliza uno nuevo.' },
  { title: 'Si se rompe o se sale', text: 'Detén la actividad y sustituye el preservativo. Solicita orientación cuanto antes sobre anticoncepción de emergencia, pruebas de ITS y, si procede, profilaxis del VIH: debe iniciarse antes de 72 horas y cuanto antes mejor.' },
];
const symptoms = ref<string[]>([]);
const symptomOptions = [
  { id: 'new', label: 'Cambio nuevo, progresivo o repentino' },
  { id: 'pain', label: 'Dolor durante la erección o las relaciones' },
  { id: 'plaque', label: 'Zona endurecida, estrechamiento o acortamiento nuevos' },
  { id: 'difficulty', label: 'Dificultad funcional o malestar que me preocupa' },
];
const assessment = computed(() => assessCurvature(currentModel.value.curvature, symptoms.value.length > 0));
const directionLabels = { straight: 'Recta', up: 'Arriba', down: 'Abajo', left: 'Izquierda', right: 'Derecha' };
const ehs = ref<number | null>(null);
const ehsOptions = [
  { grade: 1, text: 'Aumenta de tamaño, pero permanece blando.' },
  { grade: 2, text: 'Está duro, pero no lo suficiente para la penetración.' },
  { grade: 3, text: 'Tiene dureza suficiente para la penetración, sin rigidez completa.' },
  { grade: 4, text: 'Está completamente duro y rígido.' },
];
const prevention = ref<'heart' | 'sleep' | 'pelvic'>('heart');
const preventionCards = [
  { id: 'heart', label: 'Corazón', title: 'Lo que cuida al corazón también cuida la erección.',
    text: 'La función eréctil depende de vasos, nervios, hormonas y contexto emocional. Actividad física adaptada, evitar el tabaco y controlar tensión, glucosa y colesterol favorecen la salud. Si las dificultades persisten, consulta; no suspendas medicación por tu cuenta.' },
  { id: 'sleep', label: 'Sueño', title: 'Descansar también forma parte del cuidado.',
    text: 'Mantén horarios de sueño regulares y cuida el estrés. Si hay ronquidos intensos, pausas respiratorias o somnolencia diurna, coméntalo con un profesional. El cansancio y la ansiedad pueden influir en una erección, sin que una ocasión aislada defina tu salud.' },
  { id: 'pelvic', label: 'Suelo pélvico', title: 'Coordinación y relajación, no solo fuerza.',
    text: 'El isquiocavernoso y el bulbocavernoso participan en la función sexual. El entrenamiento puede ayudar a algunas personas: aprende a contraer suavemente y a relajar por completo, sin contener la respiración. No lo practiques interrumpiendo la orina. Si hay dolor o tensión, solicita fisioterapia de suelo pélvico antes de insistir.' },
] as const;
const preventionCard = computed(() => preventionCards.find((item) => item.id === prevention.value)!);
function clearAnswers() { symptoms.value = []; ehs.value = null; }
</script>

<template>
  <section class="space-y-6" aria-label="Suite educativa de salud sexual">
    <article class="panel overflow-hidden" aria-labelledby="fitting-title">
      <div class="grid gap-7 p-5 sm:p-8 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p class="eyebrow text-emerald-300">01 / FITTING LAB</p>
          <h2 id="fitting-title" class="mt-3 text-2xl font-bold tracking-tight">El ajuste es personal.</h2>
          <p class="mt-3 text-sm leading-7 text-slate-400">Una orientación de partida, no una talla garantizada. Comprueba la tabla del fabricante, la longitud útil y la comodidad real.</p>
          <p class="mt-6 text-xs text-slate-400">Ancho nominal estimado · preservativo extendido en plano</p>
          <p class="mt-3 font-mono text-5xl tracking-tighter text-emerald-300 sm:text-6xl" data-testid="nominal-width">{{ format(condomAdvice.nominalWidthMm) }}<span class="ml-2 text-lg text-slate-500">mm</span></p>
          <p class="mt-4 inline-block rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{{ condomAdvice.sizeLabel }}</p>
          <dl class="mt-6 grid grid-cols-2 gap-3 text-xs">
            <div class="rounded-xl border border-slate-800 p-3"><dt class="text-slate-500">Perímetro del modelo</dt><dd class="mt-2 font-mono text-slate-200">{{ format(currentModel.dimensions.girth) }} cm</dd></div>
            <div class="rounded-xl border border-slate-800 p-3"><dt class="text-slate-500">Longitud del modelo</dt><dd class="mt-2 font-mono text-slate-200">{{ format(currentModel.dimensions.length) }} cm</dd></div>
          </dl>
          <p class="mt-4 text-xs leading-6 text-slate-400">Busca una longitud útil que cubra hasta la base los {{ format(currentModel.dimensions.length) }} cm del modelo, dejando el depósito según el envase. El ancho no permite deducir el largo del preservativo.</p>
        </div>
        <div class="rounded-xl border border-slate-800 bg-slate-950/40 p-4 sm:p-6">
          <h3 class="text-sm font-semibold">Espectro de anchos nominales</h3>
          <p class="mt-2 text-xs leading-6 text-slate-500">Bandas comerciales de ejemplo. Los huecos no significan que no existan tallas intermedias.</p>
          <div class="px-3 pb-2 pt-16">
            <div class="relative h-4 rounded-full border border-slate-700 bg-slate-800/70" role="meter" aria-label="Ancho nominal en el espectro visual"
              :aria-valuemin="FITTING_SCALE.min" :aria-valuemax="FITTING_SCALE.max"
              :aria-valuenow="Math.max(FITTING_SCALE.min, Math.min(FITTING_SCALE.max, condomAdvice.nominalWidthMm))"
              :aria-valuetext="`${format(condomAdvice.nominalWidthMm)} mm${outsideScale ? ', fuera de la escala visual' : ''}`">
              <span v-for="(band, index) in CONDOM_BANDS" :key="band.label" class="absolute inset-y-0 rounded-sm"
                :class="['bg-indigo-400/60', 'bg-indigo-500/80', 'bg-emerald-500/65', 'bg-emerald-300/75'][index]"
                :style="{ left: `${fittingPosition(band.min)}%`, width: `${fittingPosition(band.max) - fittingPosition(band.min)}%` }" aria-hidden="true"></span>
              <span class="absolute -top-1.5 h-7 w-0.5 bg-white shadow-[0_0_12px_#a5b4fc]" :style="{ left: `${marker}%` }" data-testid="fitting-marker" aria-hidden="true">
                <span class="absolute bottom-10 whitespace-nowrap rounded-md border border-indigo-400/40 bg-slate-950 px-2 py-1 font-mono text-[10px] text-indigo-200"
                  :style="{ transform: `translateX(-${marker}%)` }">{{ format(condomAdvice.nominalWidthMm) }} mm</span>
              </span>
            </div>
            <div class="mt-3 flex justify-between font-mono text-[10px] text-slate-500"><span>45 mm</span><span>58 mm</span><span>71 mm</span></div>
          </div>
          <p v-if="outsideScale" class="mt-3 text-xs leading-6 text-amber-200">El valor exacto queda fuera de la escala; el marcador se muestra en el borde, no en una talla equivalente.</p>
          <ul class="mt-5 grid grid-cols-2 gap-3">
            <li v-for="band in CONDOM_BANDS" :key="band.label" class="rounded-lg border border-slate-800 p-3">
              <p class="text-[10px] text-slate-400">{{ band.label }}</p><p class="mt-1 font-mono text-sm text-slate-200">{{ band.min }}–{{ band.max }} <span class="text-[10px] text-slate-500">mm</span></p>
            </li>
          </ul>
          <details class="mt-5 rounded-lg border border-slate-800 p-3 text-xs">
            <summary class="cursor-pointer font-medium text-indigo-200">Ver fórmula y limitaciones</summary>
            <p class="mt-3 font-mono text-slate-300">(perímetro × 10 ÷ 2) × 0,88</p>
            <p class="mt-3 leading-6 text-slate-400">{{ condomAdvice.notes }}</p>
            <p class="mt-2 leading-6 text-slate-500">Un factor fijo no reproduce la elasticidad de todos los materiales. Las bandas se asignan por proximidad al ancho calculado, no por umbrales independientes de perímetro.</p>
          </details>
        </div>
      </div>
      <div class="border-t border-slate-800 p-5 sm:p-8">
        <h3 class="text-sm font-semibold">Materiales y sensaciones</h3>
        <fieldset class="mt-4 flex flex-wrap gap-2">
          <legend class="sr-only">Material del preservativo</legend>
          <label v-for="item in materials" :key="item.id" class="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 px-3 py-3 text-xs has-checked:border-indigo-400 has-checked:bg-indigo-500/15 has-checked:text-indigo-200">
            <input v-model="material" type="radio" name="condom-material" :value="item.id" class="accent-indigo-500" />{{ item.label }}
          </label>
        </fieldset>
        <p class="mt-4 text-sm leading-7 text-slate-400">{{ selectedMaterial.description }}</p>
        <p class="mt-4 rounded-xl border px-4 py-3 text-xs leading-6" :class="selectedMaterial.oilSafe ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200' : 'border-rose-500/30 bg-rose-500/10 text-rose-200'" role="status" data-testid="lubricant-advice">
          <strong>{{ selectedMaterial.oilSafe ? 'Compatibilidad según producto.' : 'No usar aceites.' }}</strong> {{ selectedMaterial.lubricant }}
        </p>
        <div class="mt-5 grid gap-3 md:grid-cols-2">
          <details v-for="card in safetyCards" :key="card.title" class="rounded-xl border border-slate-800 bg-slate-950/30 p-4">
            <summary class="cursor-pointer text-xs font-semibold text-slate-200">{{ card.title }}</summary>
            <p class="mt-3 text-xs leading-7 text-slate-400">{{ card.text }}</p>
          </details>
        </div>
      </div>
    </article>

    <div class="grid items-start gap-6 xl:grid-cols-2">
      <article class="panel p-5 sm:p-8" aria-labelledby="curvature-title">
        <p class="eyebrow text-indigo-300">02 / CURVATURA & PEYRONIE</p>
        <h2 id="curvature-title" class="mt-3 text-xl font-bold">La forma no cuenta toda la historia.</h2>
        <p class="mt-3 text-xs leading-7 text-slate-400">Lectura del modelo, no medición de tu cuerpo. Un ángulo aislado no permite determinar si hay enfermedad.</p>
        <p class="mt-5 font-mono text-3xl text-slate-100">{{ format(assessment.degrees, 0) }}° <span class="text-xs text-slate-500">/ {{ directionLabels[currentModel.curvature.direction] }}</span></p>
        <fieldset class="mt-6 space-y-3">
          <legend class="mb-3 text-xs font-semibold text-slate-300">Si lo deseas, señala qué te preocupa:</legend>
          <label v-for="option in symptomOptions" :key="option.id" class="flex cursor-pointer items-start gap-3 text-xs leading-6 text-slate-400">
            <input v-model="symptoms" type="checkbox" :value="option.id" class="mt-1 size-4 shrink-0 accent-indigo-500" />{{ option.label }}
          </label>
        </fieldset>
        <div class="mt-6 rounded-xl border p-4" :class="assessment.recommended ? 'border-amber-500/30 bg-amber-500/10' : 'border-indigo-500/25 bg-indigo-500/5'" role="status" data-testid="curvature-advice">
          <h3 class="text-sm font-semibold" :class="assessment.recommended ? 'text-amber-200' : 'text-indigo-200'">{{ assessment.label }}</h3>
          <p class="mt-2 text-xs leading-7 text-slate-300">{{ assessment.message }}</p>
        </div>
        <details class="mt-5 text-xs">
          <summary class="cursor-pointer font-medium text-indigo-300">¿Qué es la enfermedad de Peyronie?</summary>
          <p class="mt-3 leading-7 text-slate-400">Es una alteración adquirida en la que aparece tejido cicatricial o placa fibrosa en la túnica albugínea. Puede acompañarse de curvatura, dolor o cambios de forma. No toda curvatura es Peyronie. La valoración temprana permite discutir seguimiento y tratamientos según síntomas y fase, sin garantías de resultado.</p>
        </details>
        <p class="mt-5 text-xs leading-6 text-amber-200/90">Dolor súbito tras una lesión, chasquido con hinchazón o hematoma: busca atención urgente, no esperes a evaluar el ángulo aquí.</p>
      </article>

      <article class="panel p-5 sm:p-8" aria-labelledby="ehs-title">
        <p class="eyebrow text-indigo-300">03 / ERECTION HARDNESS SCORE</p>
        <h2 id="ehs-title" class="mt-3 text-xl font-bold">Autoobservación, sin exigencias.</h2>
        <p id="ehs-description" class="mt-3 text-xs leading-7 text-slate-400">Guía educativa de los niveles EHS, no un diagnóstico ni una versión clínica oficial validada en español. La rigidez no mide el valor de una persona ni toda su salud sexual.</p>
        <fieldset class="mt-5 space-y-2" aria-describedby="ehs-description">
          <legend class="mb-3 text-xs font-semibold text-slate-300">¿Qué descripción se aproxima a tu experiencia?</legend>
          <label v-for="option in ehsOptions" :key="option.grade" class="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 p-4 has-checked:border-indigo-400/70 has-checked:bg-indigo-500/10">
            <input v-model="ehs" type="radio" name="ehs-grade" :value="option.grade" class="accent-indigo-500" />
            <span class="font-mono text-lg text-indigo-300">{{ option.grade }}</span><span class="text-xs leading-6 text-slate-300">{{ option.text }}</span>
          </label>
          <label class="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 p-3 text-xs text-slate-400">
            <input v-model="ehs" type="radio" name="ehs-grade" :value="0" class="accent-indigo-500" />No aumenta de tamaño (nivel 0 de la escala).
          </label>
        </fieldset>
        <p v-if="ehs !== null" class="mt-4 rounded-lg bg-indigo-500/10 p-4 text-xs leading-7 text-indigo-200" role="status" data-testid="ehs-result">
          Has seleccionado el nivel {{ ehs }}. {{ ehs < 3 ? 'Si esto ocurre con frecuencia o te preocupa, una consulta puede ayudar a valorar causas físicas, emocionales o medicamentosas.' : 'La dureza por sí sola no descarta problemas. Si hay cambios persistentes, dolor o malestar, consulta.' }} Una experiencia aislada no establece un diagnóstico.
        </p>
        <div class="mt-6 border-t border-slate-800 pt-5">
          <nav class="flex flex-wrap gap-2" aria-label="Recomendaciones preventivas">
            <button v-for="card in preventionCards" :key="card.id" class="secondary-button" :aria-pressed="prevention === card.id" @click="prevention = card.id">{{ card.label }}</button>
          </nav>
          <h3 class="mt-4 text-sm font-semibold">{{ preventionCard.title }}</h3><p class="mt-2 text-xs leading-7 text-slate-400">{{ preventionCard.text }}</p>
        </div>
      </article>
    </div>
    <div class="panel flex flex-wrap items-center justify-between gap-4 p-5">
      <p class="max-w-3xl text-xs leading-6 text-slate-400">Las respuestas de síntomas y EHS no se guardan con el modelo ni se envían a ningún servicio. Solo permanecen en memoria durante esta sesión. Si una erección dura más de 4 horas, busca atención urgente.</p>
      <button class="secondary-button" @click="clearAnswers">Borrar respuestas de salud</button>
    </div>
    <aside class="space-y-3 text-xs leading-6 text-slate-500" aria-label="Fuentes de salud">
      <p>Información educativa; no sustituye una valoración sanitaria ni las instrucciones del fabricante.</p>
      <p class="flex flex-wrap gap-x-5 gap-y-2">
        <a class="text-indigo-300 underline underline-offset-4" href="https://www.nhs.uk/contraception/methods-of-contraception/condoms/" target="_blank" rel="noopener noreferrer">NHS · Uso del preservativo ↗</a>
        <a class="text-indigo-300 underline underline-offset-4" href="https://www.nhsinform.scot/healthy-living/contraception/condoms/" target="_blank" rel="noopener noreferrer">NHS inform · Materiales y lubricantes ↗</a>
        <a class="text-indigo-300 underline underline-offset-4" href="https://www.niddk.nih.gov/health-information/urologic-diseases/penile-curvature-peyronies-disease" target="_blank" rel="noopener noreferrer">NIDDK · Peyronie ↗</a>
        <a class="text-indigo-300 underline underline-offset-4" href="https://pubmed.ncbi.nlm.nih.gov/17888069/" target="_blank" rel="noopener noreferrer">Mulhall et al. · Validación EHS ↗</a>
        <a class="text-indigo-300 underline underline-offset-4" href="https://www.niddk.nih.gov/health-information/urologic-diseases/erectile-dysfunction/symptoms-causes" target="_blank" rel="noopener noreferrer">NIDDK · Función eréctil ↗</a>
      </p>
    </aside>
  </section>
</template>
