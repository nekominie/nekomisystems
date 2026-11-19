<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted, nextTick, computed } from 'vue';
import type { EntityCategory, EntityRole, OfficeEntity } from '../types/office';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'created', entity: OfficeEntity): void;
}>();

// Estado del Canvas y Herramientas
const canvasRef = ref<HTMLCanvasElement | null>(null);
const gridSize = ref<32 | 64>(32);
const showGrid = ref(true);
const currentTool = ref<'pencil' | 'brush' | 'eraser' | 'bucket' | 'picker'>('pencil');
const brushSize = ref<1 | 2 | 3>(1);
const currentColor = ref('#38bdf8');
const isDrawing = ref(false);
const previewDataUrl = ref<string>('');

// Coordenadas hover para feedback visual
const hoverX = ref<number | null>(null);
const hoverY = ref<number | null>(null);

// Historial Undo / Redo
const history = ref<ImageData[]>([]);
const historyIndex = ref(-1);
const maxHistory = 20;

// Paleta de colores agrupada por usos comunes de oficina y pixel art
const paletteGroups = [
  {
    name: 'Piel & Rasgos',
    colors: ['#ffe0bd', '#ffd1b3', '#f5c6a5', '#d99b77', '#a06141', '#5c3826'],
  },
  {
    name: 'Cabello & Tonos Oscuros',
    colors: ['#0f172a', '#1e293b', '#451a03', '#78350f', '#ca8a04', '#94a3b8'],
  },
  {
    name: 'Ropa & Oficina',
    colors: ['#ffffff', '#2563eb', '#0284c7', '#0d9488', '#16a34a', '#dc2626'],
  },
  {
    name: 'Neón & Props',
    colors: ['#f43f5e', '#ec4899', '#a855f7', '#06b6d4', '#10b981', '#f59e0b'],
  },
];

// Metadatos de la Entidad
const defaultCreator = typeof localStorage !== 'undefined' ? localStorage.getItem('oficina_creator_name') || '' : '';
const form = reactive({
  name: '',
  creator: defaultCreator,
  catchphrase: '',
  category: 'Employee' as EntityCategory,
  role: 'Dev' as EntityRole,
  zone: 'Desks' as 'Cafeteria' | 'Desks' | 'Meeting' | 'Servers' | 'WaterCooler',
});

const isSubmitting = ref(false);
const errorMessage = ref<string | null>(null);

// Roles contextuales según la categoría seleccionada
const availableRoles = computed<{ role: EntityRole; label: string; icon: string }[]>(() => {
  if (form.category === 'Employee') {
    return [
      { role: 'Dev', label: 'Desarrollador', icon: '💻' },
      { role: 'Manager', label: 'Project Manager', icon: '📋' },
      { role: 'SysAdmin', label: 'SysAdmin / DevOps', icon: '🖧' },
      { role: 'Intern', label: 'Becario', icon: '🐣' },
    ];
  } else if (form.category === 'Pet') {
    return [
      { role: 'Cat', label: 'Gato de Oficina', icon: '🐱' },
      { role: 'Bug', label: 'Bug de Producción', icon: '🐛' },
    ];
  } else {
    return [
      { role: 'Roomba', label: 'Robot Limpiador', icon: '🤖' },
      { role: 'FoodProp', label: 'Comida / Snack', icon: '🍕' },
      { role: 'DecorProp', label: 'Decoración / Objeto', icon: '🪴' },
    ];
  }
});

// Coordenadas fijas de zonas para la posición inicial
const zoneCoordinates: Record<string, { x: number; y: number }> = {
  Cafeteria: { x: 180, y: 160 },
  Desks: { x: 550, y: 350 },
  Meeting: { x: 1000, y: 180 },
  Servers: { x: 1000, y: 550 },
  WaterCooler: { x: 190, y: 550 },
};

function onCategoryChange(newCat: EntityCategory) {
  form.category = newCat;
  if (newCat === 'Employee') form.role = 'Dev';
  else if (newCat === 'Pet') form.role = 'Cat';
  else form.role = 'Roomba';
}

/* ==========================================================================
   CANVAS CORE & EVENTOS DE DIBUJO
   ========================================================================== */

function getContext(): CanvasRenderingContext2D | null {
  return canvasRef.value ? canvasRef.value.getContext('2d', { willReadFrequently: true }) : null;
}

function updatePreview() {
  if (!canvasRef.value) return;
  previewDataUrl.value = canvasRef.value.toDataURL('image/png');
}

function saveHistoryState() {
  const ctx = getContext();
  if (!ctx || !canvasRef.value) return;

  const currentData = ctx.getImageData(0, 0, gridSize.value, gridSize.value);
  // Cortar futuro si se deshizo antes
  if (historyIndex.value < history.value.length - 1) {
    history.value = history.value.slice(0, historyIndex.value + 1);
  }

  history.value.push(currentData);
  if (history.value.length > maxHistory) {
    history.value.shift();
  } else {
    historyIndex.value++;
  }

  updatePreview();
}

function undo() {
  if (historyIndex.value > 0) {
    historyIndex.value--;
    const ctx = getContext();
    if (ctx && history.value[historyIndex.value]) {
      ctx.putImageData(history.value[historyIndex.value], 0, 0);
      updatePreview();
    }
  }
}

function redo() {
  if (historyIndex.value < history.value.length - 1) {
    historyIndex.value++;
    const ctx = getContext();
    if (ctx && history.value[historyIndex.value]) {
      ctx.putImageData(history.value[historyIndex.value], 0, 0);
      updatePreview();
    }
  }
}

function clearCanvas() {
  const ctx = getContext();
  if (!ctx || !canvasRef.value) return;
  ctx.clearRect(0, 0, gridSize.value, gridSize.value);
  saveHistoryState();
}

function setGridSize(size: 32 | 64) {
  if (gridSize.value === size) return;
  gridSize.value = size;
  nextTick(() => {
    initCanvas();
  });
}

function initCanvas() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = getContext();
  if (!ctx) return;

  canvas.width = gridSize.value;
  canvas.height = gridSize.value;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, gridSize.value, gridSize.value);

  history.value = [];
  historyIndex.value = -1;

  // Cargar plantilla por defecto: Dev con Hoodie
  loadTemplate('dev');
}

/* ==========================================================================
   ALGORITMOS DE PINTURA (PIXEL, BROCHA, FLOOD FILL, EYEDROPPER)
   ========================================================================== */

function getPixelCoords(e: MouseEvent | TouchEvent): { x: number; y: number } | null {
  const canvas = canvasRef.value;
  if (!canvas) return null;

  const rect = canvas.getBoundingClientRect();
  let clientX = 0;
  let clientY = 0;

  if (window.TouchEvent && e instanceof TouchEvent) {
    if (e.touches.length === 0) return null;
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else if (e instanceof MouseEvent) {
    clientX = e.clientX;
    clientY = e.clientY;
  }

  const scaleX = gridSize.value / rect.width;
  const scaleY = gridSize.value / rect.height;

  const px = Math.floor((clientX - rect.left) * scaleX);
  const py = Math.floor((clientY - rect.top) * scaleY);

  if (px < 0 || px >= gridSize.value || py < 0 || py >= gridSize.value) {
    return null;
  }

  return { x: px, y: py };
}

function drawPixelAt(x: number, y: number) {
  const ctx = getContext();
  if (!ctx) return;

  const isEraser = currentTool.value === 'eraser';
  const radius = currentTool.value === 'brush' ? brushSize.value : 1;

  ctx.imageSmoothingEnabled = false;

  if (isEraser) {
    if (radius === 1) {
      ctx.clearRect(x, y, 1, 1);
    } else {
      const offset = Math.floor(radius / 2);
      ctx.clearRect(x - offset, y - offset, radius, radius);
    }
  } else {
    ctx.fillStyle = currentColor.value;
    if (radius === 1) {
      ctx.fillRect(x, y, 1, 1);
    } else {
      const offset = Math.floor(radius / 2);
      ctx.fillRect(x - offset, y - offset, radius, radius);
    }
  }
}

// Algoritmo Flood Fill (Cubo de Pintura)
function floodFill(startX: number, startY: number, hexColor: string) {
  const ctx = getContext();
  if (!ctx || !canvasRef.value) return;

  const width = gridSize.value;
  const height = gridSize.value;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  const startPos = (startY * width + startX) * 4;
  const startR = data[startPos];
  const startG = data[startPos + 1];
  const startB = data[startPos + 2];
  const startA = data[startPos + 3];

  // Convertir color actual a RGBA
  const fillR = parseInt(hexColor.slice(1, 3), 16);
  const fillG = parseInt(hexColor.slice(3, 5), 16);
  const fillB = parseInt(hexColor.slice(5, 7), 16);
  const fillA = 255;

  if (startR === fillR && startG === fillG && startB === fillB && startA === fillA) {
    return;
  }

  function matchesStart(pos: number) {
    return (
      data[pos] === startR &&
      data[pos + 1] === startG &&
      data[pos + 2] === startB &&
      data[pos + 3] === startA
    );
  }

  function colorPixel(pos: number) {
    data[pos] = fillR;
    data[pos + 1] = fillG;
    data[pos + 2] = fillB;
    data[pos + 3] = fillA;
  }

  const queue: [number, number][] = [[startX, startY]];
  const visited = new Uint8Array(width * height);
  visited[startY * width + startX] = 1;

  while (queue.length > 0) {
    const [cx, cy] = queue.pop()!;
    const pos = (cy * width + cx) * 4;
    colorPixel(pos);

    const neighbors: [number, number][] = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const nIndex = ny * width + nx;
        if (!visited[nIndex]) {
          visited[nIndex] = 1;
          const nPos = nIndex * 4;
          if (matchesStart(nPos)) {
            queue.push([nx, ny]);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  saveHistoryState();
}

// Cuentagotas (Eyedropper)
function pickColorAt(x: number, y: number) {
  const ctx = getContext();
  if (!ctx) return;
  const pixel = ctx.getImageData(x, y, 1, 1).data;
  if (pixel[3] > 0) {
    const r = pixel[0].toString(16).padStart(2, '0');
    const g = pixel[1].toString(16).padStart(2, '0');
    const b = pixel[2].toString(16).padStart(2, '0');
    currentColor.value = `#${r}${g}${b}`;
    currentTool.value = 'pencil';
  }
}

function handlePointerDown(e: MouseEvent | TouchEvent) {
  const coords = getPixelCoords(e);
  if (!coords) return;

  if (currentTool.value === 'picker') {
    pickColorAt(coords.x, coords.y);
    return;
  }

  if (currentTool.value === 'bucket') {
    floodFill(coords.x, coords.y, currentColor.value);
    return;
  }

  isDrawing.value = true;
  drawPixelAt(coords.x, coords.y);
  updatePreview();
}

function handlePointerMove(e: MouseEvent | TouchEvent) {
  const coords = getPixelCoords(e);
  if (coords) {
    hoverX.value = coords.x;
    hoverY.value = coords.y;
  } else {
    hoverX.value = null;
    hoverY.value = null;
  }

  if (!isDrawing.value || !coords) return;
  drawPixelAt(coords.x, coords.y);
  updatePreview();
}

function handlePointerUp() {
  if (isDrawing.value) {
    isDrawing.value = false;
    saveHistoryState();
  }
}

/* ==========================================================================
   PLANTILLAS RÁPIDAS (DEV, GATO, ROBOT, CAFÉ, PLANTA)
   ========================================================================== */

function loadTemplate(type: 'dev' | 'cat' | 'roomba' | 'coffee' | 'plant') {
  const ctx = getContext();
  if (!ctx || !canvasRef.value) return;

  ctx.clearRect(0, 0, gridSize.value, gridSize.value);
  ctx.imageSmoothingEnabled = false;

  const scale = gridSize.value === 64 ? 2 : 1;
  const p = (x: number, y: number, color: string, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
  };

  if (type === 'dev') {
    form.name = form.name || 'Junior Dev';
    form.category = 'Employee';
    form.role = 'Dev';
    form.catchphrase = form.catchphrase || 'En mi local sí funciona ¯\\_(ツ)_/¯';

    // Cabello
    p(11, 4, '#1e293b', 10, 4);
    p(10, 6, '#1e293b', 1, 4);
    p(21, 6, '#1e293b', 1, 4);

    // Cara (piel)
    p(11, 8, '#ffd1b3', 10, 7);

    // Lentes / Ojos (Pixel Art)
    p(12, 10, '#0f172a', 3, 3);
    p(17, 10, '#0f172a', 3, 3);
    p(13, 11, '#38bdf8', 1, 1);
    p(18, 11, '#38bdf8', 1, 1);
    p(15, 11, '#0f172a', 2, 1);

    // Sonrisa
    p(15, 13, '#e11d48', 2, 1);

    // Hoodie Azul
    p(9, 15, '#2563eb', 14, 11);
    p(14, 15, '#1d4ed8', 4, 11);
    p(15, 16, '#93c5fd', 2, 10);

    // Manos / Teclado
    p(7, 20, '#ffd1b3', 2, 3);
    p(23, 20, '#ffd1b3', 2, 3);
    p(10, 22, '#475569', 12, 4);
    p(11, 23, '#e2e8f0', 10, 2);

    // Piernas / Pantalón
    p(11, 26, '#1e293b', 4, 5);
    p(17, 26, '#1e293b', 4, 5);
  } else if (type === 'cat') {
    form.name = form.name || 'Michi Neko';
    form.category = 'Pet';
    form.role = 'Cat';
    form.catchphrase = form.catchphrase || '*Miau* (acabo de tirar una pluma)';

    // Orejas
    p(9, 6, '#f97316', 3, 4);
    p(20, 6, '#f97316', 3, 4);
    p(10, 7, '#f472b6', 1, 2);
    p(21, 7, '#f472b6', 1, 2);

    // Cabeza naranja
    p(8, 10, '#ea580c', 16, 9);
    p(9, 9, '#ea580c', 14, 1);

    // Ojos Verdes
    p(11, 13, '#10b981', 3, 3);
    p(18, 13, '#10b981', 3, 3);
    p(12, 14, '#0f172a', 1, 1);
    p(19, 14, '#0f172a', 1, 1);

    // Nariz y bigotes
    p(15, 15, '#fb7185', 2, 1);
    p(6, 14, '#ffffff', 4, 1);
    p(6, 16, '#ffffff', 4, 1);
    p(22, 14, '#ffffff', 4, 1);
    p(22, 16, '#ffffff', 4, 1);

    // Cuerpo
    p(10, 19, '#f97316', 12, 9);
    p(13, 20, '#ffedd5', 6, 7);

    // Patitas y Cola
    p(10, 28, '#ffffff', 3, 2);
    p(19, 28, '#ffffff', 3, 2);
    p(22, 23, '#ea580c', 5, 2);
    p(25, 20, '#ea580c', 2, 4);
  } else if (type === 'roomba') {
    form.name = form.name || 'Roomba 3000';
    form.category = 'Prop';
    form.role = 'Roomba';
    form.catchphrase = form.catchphrase || '*BEEP BOOP* Aspirando migajas';

    // Cuerpo circular
    p(10, 12, '#334155', 12, 12);
    p(8, 14, '#1e293b', 16, 8);
    p(12, 10, '#475569', 8, 16);

    // Sensor central y luces
    p(14, 16, '#06b6d4', 4, 4);
    p(15, 17, '#ffffff', 2, 2);

    // Bumper metálico
    p(7, 18, '#64748b', 18, 2);
    p(6, 19, '#0284c7', 20, 2);

    // Luces de estado
    p(11, 13, '#22c55e', 2, 1);
    p(19, 13, '#ef4444', 2, 1);
  } else if (type === 'coffee') {
    form.name = form.name || 'Café Doble';
    form.category = 'Prop';
    form.role = 'FoodProp';
    form.catchphrase = form.catchphrase || 'Combustible esencial para programar';

    // Vapor
    p(13, 6, '#e2e8f0', 2, 3);
    p(17, 4, '#e2e8f0', 2, 4);
    p(14, 10, '#cbd5e1', 1, 2);
    p(18, 9, '#cbd5e1', 1, 2);

    // Taza roja
    p(10, 13, '#dc2626', 12, 13);
    p(12, 14, '#78350f', 8, 3); // café adentro

    // Asa de la taza
    p(22, 16, '#dc2626', 3, 7);
    p(23, 18, '#0f172a', 1, 3);

    // Plato
    p(8, 26, '#f1f5f9', 16, 2);
  } else if (type === 'plant') {
    form.name = form.name || 'Monstera Godínez';
    form.category = 'Prop';
    form.role = 'DecorProp';
    form.catchphrase = form.catchphrase || 'Dando oxígeno y soporte emocional';

    // Maceta terracota
    p(11, 20, '#ea580c', 10, 8);
    p(10, 19, '#c2410c', 12, 2);
    p(12, 28, '#9a3412', 8, 1);

    // Hojas verdes
    p(14, 14, '#15803d', 4, 6);
    p(9, 10, '#22c55e', 6, 6);
    p(17, 8, '#16a34a', 7, 7);
    p(7, 13, '#15803d', 5, 4);
    p(20, 13, '#4ade80', 4, 5);
  }

  saveHistoryState();
}

/* ==========================================================================
   EXPORTAR Y CREAR ENTIDAD
   ========================================================================== */

async function handleSubmit() {
  errorMessage.value = null;

  if (!form.name.trim()) {
    errorMessage.value = 'Por favor escribe un nombre para el personaje u objeto.';
    return;
  }

  if (!canvasRef.value) return;

  // Verificar que el canvas no esté totalmente vacío
  const ctx = getContext();
  if (ctx) {
    const data = ctx.getImageData(0, 0, gridSize.value, gridSize.value).data;
    let hasPixels = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 10) {
        hasPixels = true;
        break;
      }
    }
    if (!hasPixels) {
      errorMessage.value = '¡El lienzo está vacío! Dibuja algo o elige una plantilla.';
      return;
    }
  }

  isSubmitting.value = true;

  try {
    const spriteBase64 = canvasRef.value.toDataURL('image/png');
    const coords = zoneCoordinates[form.zone] || { x: 500, y: 350 };

    // Guardar nombre de creador en localStorage para comodidad
    if (form.creator.trim() && typeof localStorage !== 'undefined') {
      localStorage.setItem('oficina_creator_name', form.creator.trim());
    }

    const newEntity: Partial<OfficeEntity> = {
      name: form.name.trim().slice(0, 20),
      creator: (form.creator.trim() || 'Anon').slice(0, 15),
      catchphrase: (form.catchphrase.trim() || '¡Hola! Trabajo en la oficina.').slice(0, 50),
      category: form.category,
      role: form.role,
      spriteBase64,
      x: coords.x + (Math.random() * 40 - 20),
      y: coords.y + (Math.random() * 40 - 20),
      targetX: coords.x,
      targetY: coords.y,
      state: 'Idle',
      currentSpeech: form.catchphrase.trim() || null,
    };

    emit('created', newEntity as OfficeEntity);
    emit('close');
  } catch (err: any) {
    console.error('Error al exportar entidad:', err);
    errorMessage.value = 'Ocurrió un error al crear la entidad. Intenta de nuevo.';
  } finally {
    isSubmitting.value = false;
  }
}

// Shortcuts de teclado (Ctrl+Z, Ctrl+Y, B, E, G)
function handleKeyDown(e: KeyboardEvent) {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (e.key.toLowerCase() === 'b') {
    currentTool.value = 'pencil';
  } else if (e.key.toLowerCase() === 'e') {
    currentTool.value = 'eraser';
  } else if (e.key.toLowerCase() === 'g') {
    currentTool.value = 'bucket';
  } else if (e.key === 'Escape') {
    emit('close');
  }
}

onMounted(() => {
  initCanvas();
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('mouseup', handlePointerUp);
  window.addEventListener('touchend', handlePointerUp);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('mouseup', handlePointerUp);
  window.removeEventListener('touchend', handlePointerUp);
});
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
    <!-- Contenedor Modal -->
    <div
      class="bg-slate-900 border-2 border-cyan-500/50 rounded-2xl shadow-2xl shadow-cyan-950/50 max-w-4xl w-full flex flex-col max-h-[95vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200"
    >
      <!-- Cabecera -->
      <div class="px-5 py-3.5 border-b border-slate-700/80 bg-slate-950/60 flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <span class="text-2xl drop-shadow">🎨</span>
          <div>
            <h2 class="text-base sm:text-lg font-black tracking-wide text-cyan-300 uppercase">
              Contratar Empleado o Crear Prop
            </h2>
            <p class="text-[11px] text-slate-400">
              Dibuja tu personaje en Pixel Art y suéltalo en tiempo real en La Oficina del Caos.
            </p>
          </div>
        </div>

        <button
          type="button"
          @click="emit('close')"
          class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center text-sm font-bold border border-slate-700 transition-colors"
          title="Cerrar modal (Esc)"
        >
          ✕
        </button>
      </div>

      <!-- Cuerpo del Modal: 2 Columnas -->
      <div class="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
        
        <!-- ====================================================================
             COLUMNA IZQUIERDA: CANVAS PIXEL ART & HERRAMIENTAS (7 Cols)
             ==================================================================== -->
        <div class="md:col-span-7 flex flex-col gap-3">
          
          <!-- Barra Superior de Herramientas -->
          <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 p-2 rounded-xl border border-slate-800">
            <!-- Selector de Resolución -->
            <div class="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-700 text-xs font-bold">
              <button
                type="button"
                @click="setGridSize(32)"
                class="px-2 py-1 rounded transition-colors"
                :class="gridSize === 32 ? 'bg-cyan-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'"
              >
                32x32
              </button>
              <button
                type="button"
                @click="setGridSize(64)"
                class="px-2 py-1 rounded transition-colors"
                :class="gridSize === 64 ? 'bg-cyan-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'"
              >
                64x64
              </button>
            </div>

            <!-- Botones de Herramientas -->
            <div class="flex items-center gap-1">
              <button
                type="button"
                @click="currentTool = 'pencil'"
                class="p-1.5 rounded-lg border text-sm transition-all"
                :class="currentTool === 'pencil' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'"
                title="Lápiz (B)"
              >
                ✏️
              </button>

              <button
                type="button"
                @click="currentTool = 'brush'"
                class="p-1.5 rounded-lg border text-sm transition-all"
                :class="currentTool === 'brush' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'"
                title="Brocha gruesa"
              >
                🖌️
              </button>

              <button
                type="button"
                @click="currentTool = 'eraser'"
                class="p-1.5 rounded-lg border text-sm transition-all"
                :class="currentTool === 'eraser' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'"
                title="Borrador (E)"
              >
                🧹
              </button>

              <button
                type="button"
                @click="currentTool = 'bucket'"
                class="p-1.5 rounded-lg border text-sm transition-all"
                :class="currentTool === 'bucket' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'"
                title="Cubo de Relleno (G)"
              >
                🪣
              </button>

              <button
                type="button"
                @click="currentTool = 'picker'"
                class="p-1.5 rounded-lg border text-sm transition-all"
                :class="currentTool === 'picker' ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'"
                title="Cuentagotas / Gotero"
              >
                💧
              </button>
            </div>

            <!-- Undo / Redo / Limpiar -->
            <div class="flex items-center gap-1">
              <button
                type="button"
                @click="undo"
                :disabled="historyIndex <= 0"
                class="p-1.5 rounded-lg border bg-slate-800 border-slate-700 text-slate-300 hover:text-white disabled:opacity-40 disabled:pointer-events-none text-xs font-bold"
                title="Deshacer (Ctrl+Z)"
              >
                ↩
              </button>

              <button
                type="button"
                @click="redo"
                :disabled="historyIndex >= history.length - 1"
                class="p-1.5 rounded-lg border bg-slate-800 border-slate-700 text-slate-300 hover:text-white disabled:opacity-40 disabled:pointer-events-none text-xs font-bold"
                title="Rehacer (Ctrl+Y)"
              >
                ↪
              </button>

              <button
                type="button"
                @click="clearCanvas"
                class="p-1.5 rounded-lg border bg-rose-950/40 border-rose-700/60 text-rose-300 hover:bg-rose-900/60 text-xs font-bold"
                title="Limpiar Lienzo"
              >
                🗑️
              </button>
            </div>
          </div>

          <!-- Área del Canvas con Cuadrícula y Fondo Damero -->
          <div class="relative flex items-center justify-center p-3 bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden select-none">
            
            <div
              class="relative border-2 border-slate-700 rounded-lg shadow-inner overflow-hidden"
              style="
                background-image: linear-gradient(45deg, #1e293b 25%, transparent 25%),
                  linear-gradient(-45deg, #1e293b 25%, transparent 25%),
                  linear-gradient(45deg, transparent 75%, #1e293b 75%),
                  linear-gradient(-45deg, transparent 75%, #1e293b 75%);
                background-size: 16px 16px;
                background-position: 0 0, 0 8px, 8px -8px, -8px 0px;
                background-color: #0f172a;
              "
            >
              <canvas
                ref="canvasRef"
                class="w-[280px] h-[280px] sm:w-[320px] sm:h-[320px] cursor-crosshair touch-none"
                style="image-rendering: pixelated;"
                @mousedown="handlePointerDown"
                @mousemove="handlePointerMove"
                @touchstart.prevent="handlePointerDown"
                @touchmove.prevent="handlePointerMove"
              ></canvas>

              <!-- Malla de Cuadrícula (Grid Overlay opcional) -->
              <div
                v-if="showGrid"
                class="absolute inset-0 pointer-events-none"
                :style="{
                  backgroundImage: `linear-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.08) 1px, transparent 1px)`,
                  backgroundSize: `${(gridSize === 32 ? 320 : 320) / gridSize}px ${(gridSize === 32 ? 320 : 320) / gridSize}px`,
                }"
              ></div>
            </div>

            <!-- Info de coordenadas y toggle de cuadrícula -->
            <div class="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] text-slate-400 font-mono pointer-events-none">
              <div>
                <span v-if="hoverX !== null && hoverY !== null">
                  X: {{ hoverX }}, Y: {{ hoverY }}
                </span>
                <span v-else>Listo para pintar</span>
              </div>
              <button
                type="button"
                @click="showGrid = !showGrid"
                class="pointer-events-auto bg-slate-800/80 hover:bg-slate-700 px-2 py-0.5 rounded text-slate-300 font-sans border border-slate-700 text-[10px]"
              >
                {{ showGrid ? 'Ocultar Red' : 'Ver Red' }}
              </button>
            </div>
          </div>

          <!-- Selector de Colores y Paleta -->
          <div class="bg-slate-950/70 p-3 rounded-xl border border-slate-800 flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-300 uppercase tracking-wider">Paleta de Colores:</span>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-mono font-bold text-slate-300">{{ currentColor }}</span>
                <label class="relative w-6 h-6 rounded-md overflow-hidden cursor-pointer border border-slate-600 shadow-sm">
                  <input
                    type="color"
                    v-model="currentColor"
                    class="absolute -top-2 -left-2 w-10 h-10 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <template v-for="group in paletteGroups" :key="group.name">
                <button
                  v-for="color in group.colors"
                  :key="color"
                  type="button"
                  @click="currentColor = color; if (currentTool === 'eraser') currentTool = 'pencil';"
                  class="w-6 h-6 rounded-md border transition-transform active:scale-90"
                  :class="currentColor.toLowerCase() === color.toLowerCase() ? 'ring-2 ring-cyan-400 scale-110 z-10 border-white' : 'border-slate-700/80 hover:scale-105'"
                  :style="{ backgroundColor: color }"
                  :title="color"
                ></button>
              </template>
            </div>
          </div>

          <!-- Plantillas Rápidas (Presets) -->
          <div class="flex items-center gap-2 overflow-x-auto py-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap">
              Plantillas:
            </span>
            <button
              type="button"
              @click="loadTemplate('dev')"
              class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 whitespace-nowrap transition-all"
            >
              🧑‍💻 Dev
            </button>
            <button
              type="button"
              @click="loadTemplate('cat')"
              class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 whitespace-nowrap transition-all"
            >
              🐱 Michi
            </button>
            <button
              type="button"
              @click="loadTemplate('roomba')"
              class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 whitespace-nowrap transition-all"
            >
              🤖 Roomba
            </button>
            <button
              type="button"
              @click="loadTemplate('coffee')"
              class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 whitespace-nowrap transition-all"
            >
              ☕ Café
            </button>
            <button
              type="button"
              @click="loadTemplate('plant')"
              class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 whitespace-nowrap transition-all"
            >
              🪴 Planta
            </button>
          </div>
        </div>

        <!-- ====================================================================
             COLUMNA DERECHA: PREVIEW EN VIVO & DATOS DE LA ENTIDAD (5 Cols)
             ==================================================================== -->
        <div class="md:col-span-5 flex flex-col justify-between gap-4">
          
          <!-- Previsualización en Vivo tipo Standee con Efecto Papel -->
          <div class="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 flex flex-col items-center justify-center relative overflow-hidden min-h-[170px]">
            <!-- Patrón de piso en el preview -->
            <div class="absolute inset-0 opacity-20 pointer-events-none office-grid-floor"></div>

            <div class="text-[10px] font-bold text-slate-400 uppercase tracking-widest absolute top-2 left-3">
              Previsualización en Vivo
            </div>

            <!-- Globo de diálogo simulado -->
            <div
              v-if="form.catchphrase"
              class="comic-bubble bg-white text-slate-900 border-2 border-slate-900 px-3 py-1 rounded-xl text-xs font-black shadow-lg mb-2 max-w-[200px] truncate text-center z-10"
            >
              {{ form.catchphrase }}
            </div>

            <!-- Standee animado -->
            <div class="relative flex items-center justify-center w-24 h-24 z-10">
              <!-- Sombra -->
              <div class="absolute bottom-1 w-16 h-4 bg-black/50 rounded-full blur-[2px] -z-10"></div>
              
              <!-- Imagen del sprite dibujado -->
              <img
                v-if="previewDataUrl"
                :src="previewDataUrl"
                alt="Standee preview"
                class="w-20 h-20 object-contain paper-standee anim-working select-none pointer-events-none"
              />
            </div>

            <!-- Name Tag preview -->
            <div class="mt-1 bg-slate-950 border border-slate-700 text-white rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-tight flex items-center gap-1 shadow z-10">
              <span>{{ availableRoles.find(r => r.role === form.role)?.icon || '⭐' }}</span>
              <span>{{ form.name || 'Sin nombre' }}</span>
            </div>
          </div>

          <!-- Formulario de Configuración -->
          <div class="flex flex-col gap-3">
            
            <!-- Nombre -->
            <div>
              <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                Nombre del Personaje / Objeto *
              </label>
              <input
                type="text"
                v-model="form.name"
                maxlength="20"
                placeholder="ej. Junior Dev, Godínez..."
                class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all font-semibold"
                required
              />
            </div>

            <!-- Creador y Frase -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Tu Nombre / Alias
                </label>
                <input
                  type="text"
                  v-model="form.creator"
                  maxlength="15"
                  placeholder="ej. David, Anon..."
                  class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all font-semibold"
                />
              </div>

              <div>
                <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Zona Inicial
                </label>
                <select
                  v-model="form.zone"
                  class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all font-semibold"
                >
                  <option value="Desks">💻 Escritorios</option>
                  <option value="Cafeteria">🍕 Cafetería</option>
                  <option value="Meeting">📋 Sala de Juntas</option>
                  <option value="Servers">🖧 Servidores</option>
                  <option value="WaterCooler">💧 Garrafón</option>
                </select>
              </div>
            </div>

            <!-- Frase Célebre -->
            <div>
              <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                Frase Célebre / Muletilla
              </label>
              <input
                type="text"
                v-model="form.catchphrase"
                maxlength="50"
                placeholder="ej. En mi local sí funciona..."
                class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition-all font-semibold"
              />
            </div>

            <!-- Categoría -->
            <div>
              <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                Categoría
              </label>
              <div class="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-bold">
                <button
                  type="button"
                  @click="onCategoryChange('Employee')"
                  class="py-1.5 rounded transition-all text-center"
                  :class="form.category === 'Employee' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'"
                >
                  👔 Empleado
                </button>
                <button
                  type="button"
                  @click="onCategoryChange('Pet')"
                  class="py-1.5 rounded transition-all text-center"
                  :class="form.category === 'Pet' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'"
                >
                  🐾 Mascota
                </button>
                <button
                  type="button"
                  @click="onCategoryChange('Prop')"
                  class="py-1.5 rounded transition-all text-center"
                  :class="form.category === 'Prop' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'"
                >
                  📦 Objeto
                </button>
              </div>
            </div>

            <!-- Rol / Subtipo -->
            <div>
              <label class="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1">
                Rol o Tipo
              </label>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  v-for="item in availableRoles"
                  :key="item.role"
                  type="button"
                  @click="form.role = item.role"
                  class="px-2.5 py-1.5 rounded-lg border text-left text-xs font-semibold flex items-center gap-1.5 transition-all"
                  :class="form.role === item.role ? 'bg-cyan-950/60 border-cyan-400 text-cyan-200' : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'"
                >
                  <span>{{ item.icon }}</span>
                  <span class="truncate">{{ item.label }}</span>
                </button>
              </div>
            </div>

          </div>

          <!-- Mensaje de Error si hay -->
          <div
            v-if="errorMessage"
            class="p-2 bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs font-bold rounded-lg text-center"
          >
            {{ errorMessage }}
          </div>

          <!-- Botones de Acción -->
          <div class="flex items-center gap-3 pt-2">
            <button
              type="button"
              @click="emit('close')"
              class="w-1/3 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-bold text-xs transition-colors"
            >
              Cancelar
            </button>

            <button
              type="button"
              @click="handleSubmit"
              :disabled="isSubmitting"
              class="w-2/3 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-cyan-500/25 border border-cyan-400/40 active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <span>🚀</span>
              <span>{{ isSubmitting ? 'Contratando...' : 'Soltar en la Oficina' }}</span>
            </button>
          </div>

        </div>

      </div>
    </div>
  </div>
</template>