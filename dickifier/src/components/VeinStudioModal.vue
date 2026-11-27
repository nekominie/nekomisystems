<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useDickifierStore } from '../stores/useDickifierStore';
import { getVeinCanvasSize, stampVeinPreset } from '../config/veinPresets';
import { blurHeightCanvas, generateNormalTexture } from '../three/NormalMapGenerator';
import { isRasterDataUrl } from '../utils/modelValidation';
import {
  X,
  Paintbrush,
  Eraser,
  Hand,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Droplets,
  Trash2,
  Undo2,
  Redo2,
  Check,
} from 'lucide-vue-next';

const emit = defineEmits<{ close: []; applied: [] }>();
const store = useDickifierStore();
const editingModelId = store.currentModel.id;
const dialog = ref<HTMLDialogElement | null>(null);
const viewportBox = ref<HTMLElement | null>(null);
const drawing = ref<HTMLCanvasElement | null>(null);
const preview = ref<HTMLCanvasElement | null>(null);
const tool = ref<'brush' | 'eraser' | 'pan'>('brush');
const zoom = ref(1);
const pan = ref({ x: 0, y: 0 });
const brushSize = ref(12), opacity = ref(0.8), blur = ref(2);
const dirty = ref(false), busy = ref(false), loading = ref(true);
const error = ref(''), information = ref('');
const historyIndex = ref(-1), historyLength = ref(0);
let history: ImageData[] = [];
let activePointer: number | null = null;
const pointers = new Map<number, { x: number; y: number }>();
let isGesturing = false;
let gestureStartDist = 0;
let gestureStartZoom = 1;
let gestureStartCenter = { x: 0, y: 0 };
let gestureStartPan = { x: 0, y: 0 };
let preStrokeImage: ImageData | null = null;
let preStrokeDirty = false;
let previous = { x: 0, y: 0 };
let previewTimer: ReturnType<typeof setTimeout> | null = null;
let alive = true;
let previousOverflow = '';
let previousFocus: HTMLElement | null = null;

const canvasSize = computed(() =>
  getVeinCanvasSize(
    store.currentModel.dimensions.length,
    store.currentModel.dimensions.girth,
    store.currentModel.glans.length,
  ),
);
const previewSize = computed(() => ({
  width: Math.max(64, Math.round(canvasSize.value.width / 4)),
  height: Math.max(64, Math.round(canvasSize.value.height / 4)),
}));
const marginY = computed(() => Math.max(12, Math.round(canvasSize.value.height * 0.046875)));

const canvasTransformStyle = computed(() => ({
  transform: `translate3d(${pan.value.x}px, ${pan.value.y}px, 0) scale(${zoom.value})`,
  transformOrigin: 'center center',
}));

function context() {
  const value = drawing.value?.getContext('2d', { willReadFrequently: true });
  if (!value) throw new Error('Tu navegador no permite acceder al lienzo 2D.');
  return value;
}
function remember() {
  const { width, height } = canvasSize.value;
  const image = context().getImageData(0, 0, width, height);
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
      const { width: pw, height: ph } = previewSize.value;
      const small = document.createElement('canvas'); small.width = pw; small.height = ph;
      small.getContext('2d')!.drawImage(drawing.value, 0, 0, pw, ph);
      const texture = generateNormalTexture(small, blur.value / 4, 8);
      preview.value.getContext('2d')?.drawImage(texture.image as HTMLCanvasElement, 0, 0, pw, ph);
      texture.dispose();
    } catch (cause) { error.value = cause instanceof Error ? cause.message : 'No se pudo generar la vista previa.'; }
  }, 80);
}
watch(blur, queuePreview);

function clear() {
  if (busy.value || loading.value || !drawing.value) return;
  stampVeinPreset(drawing.value, 'minimal');
  dirty.value = true;
  remember(); queuePreview();
}
function soften() {
  if (!drawing.value || busy.value || loading.value) return;
  blurHeightCanvas(drawing.value, blur.value || 1);
  dirty.value = true;
  remember(); queuePreview();
}
function undo(delta: number) {
  const next = historyIndex.value + delta;
  if (next < 0 || next >= history.length || busy.value) return;
  historyIndex.value = next;
  context().putImageData(history[next]!, 0, 0);
  dirty.value = true; queuePreview();
}
function point(event: PointerEvent) {
  const rect = drawing.value!.getBoundingClientRect();
  const { width, height } = canvasSize.value;
  const padY = marginY.value;
  return { x: (event.clientX - rect.left) / rect.width * width,
    y: Math.max(padY, Math.min(height - padY, (event.clientY - rect.top) / rect.height * height)) };
}
function stroke(event: PointerEvent) {
  const next = point(event), ctx = context();
  const { width, height } = canvasSize.value;
  const padY = marginY.value;
  ctx.save(); ctx.beginPath(); ctx.rect(0, padY, width, height - padY * 2); ctx.clip();
  ctx.lineWidth = brushSize.value * (event.pointerType === 'pen' ? Math.max(0.2, event.pressure) : 1);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalAlpha = tool.value === 'eraser' ? 1 : opacity.value;
  ctx.strokeStyle = tool.value === 'eraser' ? '#000' : '#fff';
  for (const offset of [-width, 0, width]) {
    ctx.beginPath(); ctx.moveTo(previous.x + offset, previous.y);
    ctx.lineTo(next.x + offset + 0.001, next.y); ctx.stroke();
  }
  ctx.restore(); previous = next;
  dirty.value = true; queuePreview();
}
function clampPan(x: number, y: number, z: number) {
  if (z <= 1 || !viewportBox.value) return { x: 0, y: 0 };
  const rect = viewportBox.value.getBoundingClientRect();
  const maxX = Math.max(0, (rect.width * (z - 1)) / 2);
  const maxY = Math.max(0, (rect.height * (z - 1)) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y)),
  };
}
function setZoom(nextZoom: number) {
  const clamped = Math.max(1, Math.min(4, Number(nextZoom.toFixed(2))));
  zoom.value = clamped;
  pan.value = clampPan(pan.value.x, pan.value.y, clamped);
}
function resetView() {
  zoom.value = 1;
  pan.value = { x: 0, y: 0 };
}
function handleWheel(event: WheelEvent) {
  if (loading.value || busy.value) return;
  const delta = event.deltaY < 0 ? 0.25 : -0.25;
  setZoom(zoom.value + delta);
}
function pointerDown(event: PointerEvent) {
  if (loading.value || busy.value || (event.pointerType === 'mouse' && event.button !== 0)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  try { drawing.value?.setPointerCapture(event.pointerId); } catch { /* ignore */ }

  if (pointers.size >= 2) {
    if (activePointer !== null && preStrokeImage) {
      context().putImageData(preStrokeImage, 0, 0);
      dirty.value = preStrokeDirty;
      preStrokeImage = null;
      activePointer = null;
      queuePreview();
    }
    isGesturing = true;
    const pts = Array.from(pointers.values());
    const p1 = pts[0]!, p2 = pts[1]!;
    gestureStartDist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    gestureStartZoom = zoom.value;
    gestureStartCenter = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    gestureStartPan = { ...pan.value };
    return;
  }

  if (tool.value === 'pan') {
    isGesturing = true;
    gestureStartCenter = { x: event.clientX, y: event.clientY };
    gestureStartPan = { ...pan.value };
    return;
  }

  if (activePointer === null && !isGesturing) {
    preStrokeImage = context().getImageData(0, 0, canvasSize.value.width, canvasSize.value.height);
    preStrokeDirty = dirty.value;
    activePointer = event.pointerId;
    previous = point(event);
    stroke(event);
  }
}
function pointerMove(event: PointerEvent) {
  if (pointers.has(event.pointerId)) {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  if (pointers.size >= 2) {
    const pts = Array.from(pointers.values());
    const p1 = pts[0]!, p2 = pts[1]!;
    const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const nextZoom = Math.max(1, Math.min(4, gestureStartZoom * (dist / gestureStartDist)));
    zoom.value = nextZoom;
    pan.value = clampPan(
      gestureStartPan.x + (center.x - gestureStartCenter.x),
      gestureStartPan.y + (center.y - gestureStartCenter.y),
      nextZoom
    );
    return;
  }

  if (isGesturing && tool.value === 'pan' && pointers.size === 1) {
    pan.value = clampPan(
      gestureStartPan.x + (event.clientX - gestureStartCenter.x),
      gestureStartPan.y + (event.clientY - gestureStartCenter.y),
      zoom.value
    );
    return;
  }

  if (!isGesturing && event.pointerId === activePointer) {
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length ? samples : [event]) stroke(sample);
  }
}
function pointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId);
  if (drawing.value?.hasPointerCapture(event.pointerId)) {
    try { drawing.value.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
  }

  if (isGesturing) {
    if (pointers.size === 0) {
      isGesturing = false;
    }
    return;
  }

  if (event.pointerId !== activePointer) return;
  activePointer = null;
  preStrokeImage = null;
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
          if (alive) context().drawImage(image, 0, 0, canvasSize.value.width, canvasSize.value.height);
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
          <button class="icon-button" :disabled="busy" aria-label="Cerrar diseñador de venas" @click="requestClose">
            <X class="size-4" />
          </button>
        </header>
        <p v-if="error" role="alert" class="rounded-lg border border-amber-500/30 p-3 text-xs leading-6 text-amber-200">{{ error }}</p>
        <p v-if="information" class="text-xs leading-6 text-slate-400">{{ information }}</p>
        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
          <section class="min-w-0">
            <div class="mb-2 flex items-center justify-between gap-2">
              <div class="grid flex-1 grid-cols-5 text-center text-[9px] text-slate-400" aria-hidden="true"><span>Ventral</span><span>Lateral</span><span class="text-indigo-300">Dorsal / Superior</span><span>Lateral</span><span>Ventral</span></div>
              <!-- Controles rápidos de Zoom -->
              <div class="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/70 px-1.5 py-0.5 text-[11px] font-mono text-slate-300 shrink-0">
                <button type="button" class="p-1 rounded hover:bg-slate-800 disabled:opacity-35" :disabled="zoom <= 1" title="Alejar" aria-label="Alejar lienzo" @click="setZoom(zoom - 0.5)">
                  <ZoomOut class="size-3.5" />
                </button>
                <span class="min-w-[38px] text-center">{{ Math.round(zoom * 100) }}%</span>
                <button type="button" class="p-1 rounded hover:bg-slate-800 disabled:opacity-35" :disabled="zoom >= 4" title="Acercar" aria-label="Acercar lienzo" @click="setZoom(zoom + 0.5)">
                  <ZoomIn class="size-3.5" />
                </button>
                <button v-if="zoom > 1 || pan.x !== 0 || pan.y !== 0" type="button" class="p-1 rounded hover:bg-slate-800 text-indigo-300" title="Restablecer vista" aria-label="Restablecer zoom" @click="resetView">
                  <RotateCcw class="size-3.5" />
                </button>
              </div>
            </div>
            <div ref="viewportBox" class="relative overflow-hidden rounded-xl border border-slate-700 touch-none bg-black" @wheel.prevent="handleWheel">
              <div class="relative w-full will-change-transform" :class="{ 'cursor-grab active:cursor-grabbing': tool === 'pan' }" :style="canvasTransformStyle">
                <canvas ref="drawing" :width="canvasSize.width" :height="canvasSize.height" class="block w-full touch-none bg-black"
                  :style="{ aspectRatio: `${canvasSize.width} / ${canvasSize.height}` }"
                  data-testid="vein-drawing" :aria-label="`Lienzo vascular de ${canvasSize.width} por ${canvasSize.height} píxeles. Usa el puntero para dibujar.`"
                  @pointerdown.prevent="pointerDown" @pointermove.prevent="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @lostpointercapture="pointerUp"></canvas>
                <div class="pointer-events-none absolute inset-0" aria-hidden="true">
                  <span v-for="position in [25, 50, 75]" :key="position" class="absolute inset-y-0 border-l border-dashed" :class="position === 50 ? 'border-indigo-400/35' : 'border-slate-600/25'" :style="{ left: `${position}%` }"></span>
                  <span class="absolute inset-x-0 top-[4.6875%] border-t border-dashed border-slate-500/40"></span><span class="absolute inset-x-0 bottom-[4.6875%] border-t border-dashed border-slate-500/40"></span>
                  <span class="absolute right-2 top-2 rounded bg-slate-950/70 px-1 text-[9px] text-slate-400">CUELLO</span><span class="absolute bottom-2 right-2 rounded bg-slate-950/70 px-1 text-[9px] text-slate-400">BASE</span>
                </div>
              </div>
            </div>
            <p class="mt-2 text-[10px] leading-6 text-slate-500">Guías no incluidas en la textura · márgenes neutros en base y cuello · extremos U continuos · pellizco con 2 dedos o rueda para zoom</p>
          </section>
          <aside class="rounded-xl border border-slate-800 p-3">
            <h3 class="text-xs font-semibold text-indigo-200">Normal map · vista previa</h3>
            <canvas ref="preview" :width="previewSize.width" :height="previewSize.height" class="mt-3 block w-full rounded-md bg-[#8080ff]"
              :style="{ aspectRatio: `${canvasSize.width} / ${canvasSize.height}` }" data-testid="vein-preview" aria-label="Miniatura RGB de las normales generadas"></canvas>
            <p class="mt-3 text-[10px] leading-6 text-slate-400">Miniatura reducida para dibujar con fluidez. Aplicar genera el mapa completo de {{ canvasSize.width }} × {{ canvasSize.height }}.</p>
            <p class="mt-2 text-[10px] leading-6 text-slate-500">El mapa modifica la iluminación de la superficie, no la silueta ni las medidas anatómicas.</p>
          </aside>
        </div>
        <fieldset class="grid items-end gap-4 rounded-xl border border-slate-800 p-4 sm:grid-cols-3" :disabled="busy || loading">
          <legend class="px-2 text-xs font-semibold text-slate-300">Herramientas</legend>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="secondary-button gap-1.5" :aria-pressed="tool === 'brush'" @click="tool = 'brush'">
              <Paintbrush class="size-3.5" />
              <span>Pincel</span>
            </button>
            <button type="button" class="secondary-button gap-1.5" :aria-pressed="tool === 'eraser'" @click="tool = 'eraser'">
              <Eraser class="size-3.5" />
              <span>Borrador</span>
            </button>
            <button type="button" class="secondary-button gap-1.5" :aria-pressed="tool === 'pan'" @click="tool = 'pan'">
              <Hand class="size-3.5" />
              <span>Mover</span>
            </button>
          </div>
          <label class="space-y-2 text-xs text-slate-400">Grosor · {{ brushSize }} px<input v-model.number="brushSize" type="range" min="2" max="40" step="1" class="block w-full accent-indigo-500" /></label>
          <label class="space-y-2 text-xs text-slate-400">Opacidad · {{ Math.round(opacity * 100) }} %<input v-model.number="opacity" type="range" min="0.05" max="1" step="0.05" class="block w-full accent-indigo-500" /></label>
          <label class="space-y-2 text-xs text-slate-400">Suavizado al generar · {{ blur }} px<input v-model.number="blur" type="range" min="0" max="8" step="1" class="block w-full accent-indigo-500" /></label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="secondary-button gap-1.5" @click="soften">
              <Droplets class="size-3.5" />
              <span>Difuminar</span>
            </button>
            <button type="button" class="secondary-button gap-1.5 text-rose-300" @click="clear">
              <Trash2 class="size-3.5" />
              <span>Limpiar lienzo</span>
            </button>
          </div>
          <div class="flex gap-2">
            <button type="button" class="secondary-button gap-1.5" :disabled="historyIndex <= 0" @click="undo(-1)">
              <Undo2 class="size-3.5" />
              <span>Deshacer</span>
            </button>
            <button type="button" class="secondary-button gap-1.5" :disabled="historyIndex >= historyLength - 1" @click="undo(1)">
              <Redo2 class="size-3.5" />
              <span>Rehacer</span>
            </button>
          </div>
        </fieldset>
        <footer class="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
          <p role="status" class="max-w-xl text-[10px] leading-6 text-slate-400">{{ loading ? 'Recuperando dibujo…' : busy ? 'Generando mapa completo…' : 'Aplicar muestra la cara dorsal, pero no guarda en la biblioteca. Usa Guardar modelo para conservarlo.' }}</p>
          <div class="flex gap-2">
            <button type="button" class="secondary-button gap-1.5" :disabled="busy" @click="requestClose">
              <X class="size-3.5" />
              <span>Cancelar</span>
            </button>
            <button type="button" class="primary-button gap-1.5 disabled:opacity-40" :disabled="busy || loading" data-testid="apply-veins" @click="apply">
              <Check class="size-3.5" />
              <span>{{ busy ? 'Generando…' : 'Aplicar al modelo 3D' }}</span>
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>
