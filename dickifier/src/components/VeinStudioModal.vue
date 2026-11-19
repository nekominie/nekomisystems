<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useDickifierStore } from '../stores/useDickifierStore';
import { VEIN_CANVAS, VEIN_PRESETS, stampVeinPreset } from '../config/veinPresets';
import type { VeinPreset } from '../config/veinPresets';
import { blurHeightCanvas, generateNormalTexture } from '../three/NormalMapGenerator';
import { isRasterDataUrl } from '../utils/modelValidation';

const emit = defineEmits<{ close: []; applied: [] }>();
const store = useDickifierStore();
const editingModelId = store.currentModel.id;
const dialog = ref<HTMLDialogElement | null>(null);
const drawing = ref<HTMLCanvasElement | null>(null);
const preview = ref<HTMLCanvasElement | null>(null);
const tool = ref<'brush' | 'eraser'>('brush');
const brushSize = ref(12), opacity = ref(0.8), blur = ref(2);
const activePreset = ref<VeinPreset | null>(null);
const dirty = ref(false), busy = ref(false), loading = ref(true);
const error = ref(''), information = ref('');
const historyIndex = ref(-1), historyLength = ref(0);
let history: ImageData[] = [];
let activePointer: number | null = null;
let previous = { x: 0, y: 0 };
let previewTimer: ReturnType<typeof setTimeout> | null = null;
let alive = true;
let previousOverflow = '';
let previousFocus: HTMLElement | null = null;

function context() {
  const value = drawing.value?.getContext('2d', { willReadFrequently: true });
  if (!value) throw new Error('Tu navegador no permite acceder al lienzo 2D.');
  return value;
}
function remember() {
  const image = context().getImageData(0, 0, VEIN_CANVAS.width, VEIN_CANVAS.height);
  history.splice(historyIndex.value + 1);
  history.push(image);
  if (history.length > 8) history.shift();
  historyIndex.value = history.length - 1; historyLength.value = history.length;
}
function queuePreview() {
  if (previewTimer || !alive) return;
  previewTimer = setTimeout(() => {
    previewTimer = null;
    if (!drawing.value || !preview.value || !alive) return;
    try {
      const small = document.createElement('canvas'); small.width = 256; small.height = 128;
      small.getContext('2d')!.drawImage(drawing.value, 0, 0, 256, 128);
      const texture = generateNormalTexture(small, blur.value / 4, 8);
      preview.value.getContext('2d')?.drawImage(texture.image as HTMLCanvasElement, 0, 0);
      texture.dispose();
    } catch (cause) { error.value = cause instanceof Error ? cause.message : 'No se pudo generar la vista previa.'; }
  }, 80);
}
watch(blur, queuePreview);

function stamp(preset: VeinPreset) {
  if (busy.value || loading.value || !drawing.value) return;
  stampVeinPreset(drawing.value, preset);
  activePreset.value = preset; dirty.value = true;
  remember(); queuePreview();
}
function clear() {
  stamp('minimal');
  activePreset.value = null;
}
function soften() {
  if (!drawing.value || busy.value || loading.value) return;
  blurHeightCanvas(drawing.value, blur.value || 1);
  dirty.value = true; activePreset.value = null;
  remember(); queuePreview();
}
function undo(delta: number) {
  const next = historyIndex.value + delta;
  if (next < 0 || next >= history.length || busy.value) return;
  historyIndex.value = next;
  context().putImageData(history[next]!, 0, 0);
  dirty.value = true; activePreset.value = null; queuePreview();
}
function point(event: PointerEvent) {
  const rect = drawing.value!.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width * VEIN_CANVAS.width,
    y: Math.max(24, Math.min(VEIN_CANVAS.height - 24, (event.clientY - rect.top) / rect.height * VEIN_CANVAS.height)) };
}
function stroke(event: PointerEvent) {
  const next = point(event), ctx = context();
  ctx.save(); ctx.beginPath(); ctx.rect(0, 24, VEIN_CANVAS.width, VEIN_CANVAS.height - 48); ctx.clip();
  ctx.lineWidth = brushSize.value * (event.pointerType === 'pen' ? Math.max(0.2, event.pressure) : 1);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalAlpha = tool.value === 'eraser' ? 1 : opacity.value;
  ctx.strokeStyle = tool.value === 'eraser' ? '#000' : '#fff';
  for (const offset of [-VEIN_CANVAS.width, 0, VEIN_CANVAS.width]) {
    ctx.beginPath(); ctx.moveTo(previous.x + offset, previous.y);
    ctx.lineTo(next.x + offset + 0.001, next.y); ctx.stroke();
  }
  ctx.restore(); previous = next;
  dirty.value = true; activePreset.value = null; queuePreview();
}
function pointerDown(event: PointerEvent) {
  if (loading.value || busy.value || activePointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
  activePointer = event.pointerId; drawing.value!.setPointerCapture(event.pointerId);
  previous = point(event); stroke(event);
}
function pointerMove(event: PointerEvent) {
  if (event.pointerId !== activePointer) return;
  const samples = event.getCoalescedEvents?.() ?? [];
  for (const sample of samples.length ? samples : [event]) stroke(sample);
}
function pointerUp(event: PointerEvent) {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  if (drawing.value?.hasPointerCapture(event.pointerId)) drawing.value.releasePointerCapture(event.pointerId);
  remember(); queuePreview();
}
function finish() { dialog.value?.close(); emit('close'); }
function requestClose() {
  if (busy.value) return;
  if (!dirty.value || window.confirm('¿Cerrar el diseñador y descartar este borrador sin aplicar?')) finish();
}
async function apply() {
  if (!drawing.value || busy.value || loading.value || activePointer !== null) return;
  if (store.currentModel.id !== editingModelId) { error.value = 'El modelo del Estudio ha cambiado. Cierra y vuelve a abrir el diseñador.'; return; }
  busy.value = true; error.value = '';
  await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  if (!alive) return;
  if (store.currentModel.id !== editingModelId) { error.value = 'El modelo ha cambiado durante la generación. Reabre el diseñador.'; busy.value = false; return; }
  try {
    const texture = generateNormalTexture(drawing.value, blur.value, 8);
    let normal: string;
    try { normal = (texture.image as HTMLCanvasElement).toDataURL('image/png'); } finally { texture.dispose(); }
    const height = drawing.value.toDataURL('image/png');
    if (!isRasterDataUrl(normal) || !isRasterDataUrl(height)) throw new Error('El dibujo supera el tamaño de textura admitido. Simplifica los trazos.');
    store.updateSkin({ customVeinTexture: normal, veinHeightTexture: height, veinTextureType: 'normal', veinMapBlur: blur.value });
    dirty.value = false; emit('applied'); finish();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'No se pudo aplicar el mapa vascular.'; }
  finally { busy.value = false; }
}

onMounted(async () => {
  previousFocus = document.activeElement as HTMLElement;
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  dialog.value?.showModal();
  try {
    stampVeinPreset(drawing.value!, 'minimal');
    const skin = store.currentModel.skin;
    blur.value = skin.veinMapBlur ?? 2;
    const source = skin.veinHeightTexture || (skin.veinTextureType !== 'normal' ? skin.customVeinTexture : null);
    if (source) {
      if (!isRasterDataUrl(source)) throw new Error('El mapa de alturas guardado no es una imagen local válida.');
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          if (alive) context().drawImage(image, 0, 0, VEIN_CANVAS.width, VEIN_CANVAS.height);
          resolve();
        };
        image.onerror = () => reject(new Error('No se pudo recuperar el dibujo anterior. Puedes crear uno nuevo sin alterar el modelo hasta aplicar.'));
        image.src = source;
      });
    } else if (skin.customVeinTexture) information.value = 'Este normal map no conserva el dibujo original. Se abre un borrador vacío; cancelar mantiene el mapa actual.';
    if (!alive) return;
    remember(); queuePreview();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'No se pudo abrir el diseñador.'; }
  finally { if (alive) loading.value = false; }
});
onUnmounted(() => {
  alive = false;
  if (previewTimer) clearTimeout(previewTimer);
  history = [];
  document.body.style.overflow = previousOverflow;
  previousFocus?.focus({ preventScroll: true });
});
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="m-auto max-h-[94dvh] w-[min(1100px,96vw)] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
      aria-labelledby="vein-studio-title" aria-describedby="vein-studio-description" @cancel.prevent="requestClose"
      @click.self="requestClose" @keydown.ctrl.z.prevent="undo(-1)">
      <div class="space-y-5 p-4 sm:p-7">
        <header class="flex items-start justify-between gap-4">
          <div><p class="eyebrow text-indigo-300">PHALLOLAB / SURFACE LAB</p><h2 id="vein-studio-title" class="mt-2 text-xl font-bold">Estudio de venas</h2>
            <p id="vein-studio-description" class="mt-2 max-w-2xl text-xs leading-6 text-slate-400">Dibuja alturas en blanco sobre negro. El borrador no cambia el modelo hasta aplicar. Patrones ilustrativos, no una evaluación vascular.</p></div>
          <button class="icon-button" :disabled="busy" aria-label="Cerrar diseñador de venas" @click="requestClose">×</button>
        </header>
        <p v-if="error" role="alert" class="rounded-lg border border-amber-500/30 p-3 text-xs leading-6 text-amber-200">{{ error }}</p>
        <p v-if="information" class="text-xs leading-6 text-slate-400">{{ information }}</p>
        <fieldset class="flex flex-wrap gap-2" :disabled="busy || loading">
          <legend class="mb-3 text-xs font-semibold text-slate-300">Presets rápidos · sustituyen el borrador</legend>
          <button v-for="preset in VEIN_PRESETS" :key="preset.id" class="secondary-button" :aria-pressed="activePreset === preset.id"
            :data-preset="preset.id" @click="stamp(preset.id)">{{ preset.label }}</button>
        </fieldset>
        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
          <section class="min-w-0">
            <div class="mb-2 grid grid-cols-5 text-center text-[9px] text-slate-400" aria-hidden="true"><span>Ventral</span><span>Lateral</span><span class="text-indigo-300">Dorsal / Superior</span><span>Lateral</span><span>Ventral</span></div>
            <div class="relative overflow-hidden rounded-xl border border-slate-700">
              <canvas ref="drawing" :width="VEIN_CANVAS.width" :height="VEIN_CANVAS.height" class="block aspect-[2/1] w-full touch-none bg-black"
                data-testid="vein-drawing" aria-label="Lienzo vascular de 1024 por 512 píxeles. Usa el puntero para dibujar o los presets como alternativa de teclado."
                @pointerdown.prevent="pointerDown" @pointermove.prevent="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @lostpointercapture="pointerUp"></canvas>
              <div class="pointer-events-none absolute inset-0" aria-hidden="true">
                <span v-for="position in [25, 50, 75]" :key="position" class="absolute inset-y-0 border-l border-dashed" :class="position === 50 ? 'border-indigo-400/35' : 'border-slate-600/25'" :style="{ left: `${position}%` }"></span>
                <span class="absolute inset-x-0 top-[4.6875%] border-t border-dashed border-slate-500/40"></span><span class="absolute inset-x-0 bottom-[4.6875%] border-t border-dashed border-slate-500/40"></span>
                <span class="absolute right-2 top-2 rounded bg-slate-950/70 px-1 text-[9px] text-slate-400">CUELLO</span><span class="absolute bottom-2 right-2 rounded bg-slate-950/70 px-1 text-[9px] text-slate-400">BASE</span>
              </div>
            </div>
            <p class="mt-2 text-[10px] leading-6 text-slate-500">Guías no incluidas en la textura · márgenes neutros en base y cuello · extremos U continuos · ratón, lápiz o tacto</p>
          </section>
          <aside class="rounded-xl border border-slate-800 p-3">
            <h3 class="text-xs font-semibold text-indigo-200">Normal map · vista previa</h3>
            <canvas ref="preview" width="256" height="128" class="mt-3 block aspect-[2/1] w-full rounded-md bg-[#8080ff]" data-testid="vein-preview" aria-label="Miniatura RGB de las normales generadas"></canvas>
            <p class="mt-3 text-[10px] leading-6 text-slate-400">Miniatura reducida para dibujar con fluidez. Aplicar genera el mapa completo de 1024 × 512.</p>
            <p class="mt-2 text-[10px] leading-6 text-slate-500">El mapa modifica la iluminación de la superficie, no la silueta ni las medidas anatómicas.</p>
          </aside>
        </div>
        <fieldset class="grid items-end gap-4 rounded-xl border border-slate-800 p-4 sm:grid-cols-3" :disabled="busy || loading">
          <legend class="px-2 text-xs font-semibold text-slate-300">Herramientas</legend>
          <div class="flex flex-wrap gap-2"><button class="secondary-button" :aria-pressed="tool === 'brush'" @click="tool = 'brush'">Pincel</button><button class="secondary-button" :aria-pressed="tool === 'eraser'" @click="tool = 'eraser'">Goma</button></div>
          <label class="space-y-2 text-xs text-slate-400">Grosor · {{ brushSize }} px<input v-model.number="brushSize" type="range" min="2" max="40" step="1" class="block w-full accent-indigo-500" /></label>
          <label class="space-y-2 text-xs text-slate-400">Opacidad · {{ Math.round(opacity * 100) }} %<input v-model.number="opacity" type="range" min="0.05" max="1" step="0.05" class="block w-full accent-indigo-500" /></label>
          <label class="space-y-2 text-xs text-slate-400">Suavizado al generar · {{ blur }} px<input v-model.number="blur" type="range" min="0" max="8" step="1" class="block w-full accent-indigo-500" /></label>
          <div class="flex flex-wrap gap-2"><button class="secondary-button" @click="soften">Difuminar trazos</button><button class="secondary-button text-rose-300" @click="clear">Limpiar lienzo</button></div>
          <div class="flex gap-2"><button class="secondary-button" :disabled="historyIndex <= 0" @click="undo(-1)">Deshacer</button><button class="secondary-button" :disabled="historyIndex >= historyLength - 1" @click="undo(1)">Rehacer</button></div>
        </fieldset>
        <footer class="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
          <p role="status" class="max-w-xl text-[10px] leading-6 text-slate-400">{{ loading ? 'Recuperando dibujo…' : busy ? 'Generando mapa completo…' : 'Aplicar muestra la cara dorsal, pero no guarda en la biblioteca. Usa Guardar modelo para conservarlo.' }}</p>
          <div class="flex gap-2"><button class="secondary-button" :disabled="busy" @click="requestClose">Cancelar</button><button class="primary-button disabled:opacity-40" :disabled="busy || loading" data-testid="apply-veins" @click="apply">{{ busy ? 'Generando…' : 'Aplicar al modelo 3D' }}</button></div>
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>
