import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { ref, type Ref } from 'vue';
import type { ChaosState, ChaosType, OfficeEntity } from '../types/office';

export class OfficeSignalRService {
  private hubConnection: HubConnection | null = null;
  public entities: Ref<OfficeEntity[]> = ref([]);
  public chaosState: Ref<ChaosState> = ref({
    type: 'None',
    activeUntil: '',
    isActive: false,
    description: '',
  });
  public connectionStatus = ref<'connected' | 'connecting' | 'reconnecting' | 'disconnected'>('disconnected');
  public lastError = ref<string | null>(null);

  constructor() {
    this.initConnection();
  }

  private initConnection() {
    // Determinar la URL del Hub: en dev / prod con proxy usamos '/officehub';
    // como fallback directo si no hay proxy o corre en otro puerto, usamos 'http://localhost:5190/officehub'
    const isViteDev = window.location.port === '5173' || window.location.port === '4173';
    const hubUrl = isViteDev ? '/officehub' : (window.location.hostname === 'localhost' ? 'http://localhost:5190/officehub' : '/officehub');

    this.hubConnection = new HubConnectionBuilder()
      .withUrl(hubUrl)
      .withAutomaticReconnect([0, 1000, 2500, 5000, 10000])
      .configureLogging(LogLevel.Warning)
      .build();

    this.setupListeners();
  }

  private setupListeners() {
    if (!this.hubConnection) return;

    this.hubConnection.onreconnecting((err) => {
      console.warn('[OfficeSignalR] Reconectando con el servidor...', err);
      this.connectionStatus.value = 'reconnecting';
    });

    this.hubConnection.onreconnected((connectionId) => {
      console.log('[OfficeSignalR] Reconectado exitosamente. ConnectionId:', connectionId);
      this.connectionStatus.value = 'connected';
      this.lastError.value = null;
    });

    this.hubConnection.onclose((err) => {
      console.warn('[OfficeSignalR] Conexión cerrada.', err);
      this.connectionStatus.value = 'disconnected';
    });

    // 1. Estado inicial al conectarse
    this.hubConnection.on('ReceiveInitialState', (initialEntities: OfficeEntity[], chaos: ChaosState) => {
      this.entities.value = initialEntities || [];
      if (chaos) this.chaosState.value = chaos;
      console.log(`[OfficeSignalR] Recibido estado inicial: ${this.entities.value.length} entidades.`);
    });

    // 2. Tick de la oficina (cada 2.5s)
    this.hubConnection.on('OfficeTick', (tickEntities: OfficeEntity[], chaos?: ChaosState) => {
      if (chaos) {
        this.chaosState.value = chaos;
      }
      this.syncEntities(tickEntities);
    });

    // 3. Entidad creada por otro usuario
    this.hubConnection.on('EntityCreated', (newEntity: OfficeEntity) => {
      const idx = this.entities.value.findIndex((e) => e.id === newEntity.id);
      if (idx >= 0) {
        this.entities.value[idx] = newEntity;
      } else {
        this.entities.value.push(newEntity);
      }
    });

    // 4. Entidad movida por Drag & Drop
    this.hubConnection.on('EntityMoved', (movedEntity: OfficeEntity) => {
      const target = this.entities.value.find((e) => e.id === movedEntity.id);
      if (target) {
        target.x = movedEntity.x;
        target.y = movedEntity.y;
        target.targetX = movedEntity.targetX;
        target.targetY = movedEntity.targetY;
        target.state = movedEntity.state;
      }
    });

    // 5. Caos Global desatado
    this.hubConnection.on('ChaosTriggered', (chaos: ChaosState) => {
      this.chaosState.value = chaos;
    });
  }

  /**
   * Sincronización suave: conserva referencias para que Vue no vuelva a renderizar todo el DOM
   */
  private syncEntities(updatedList: OfficeEntity[]) {
    if (!updatedList) return;

    // Actualizar o agregar
    for (const incoming of updatedList) {
      const existing = this.entities.value.find((e) => e.id === incoming.id);
      if (existing) {
        existing.targetX = incoming.targetX;
        existing.targetY = incoming.targetY;
        existing.x = incoming.x;
        existing.y = incoming.y;
        existing.state = incoming.state;
        existing.currentSpeech = incoming.currentSpeech;
        existing.name = incoming.name;
        existing.role = incoming.role;
        existing.spriteBase64 = incoming.spriteBase64;
      } else {
        this.entities.value.push(incoming);
      }
    }

    // Remover las que hayan sido archivadas (> 80)
    const incomingIds = new Set(updatedList.map((e) => e.id));
    this.entities.value = this.entities.value.filter((e) => incomingIds.has(e.id));
  }

  public async start(): Promise<void> {
    if (!this.hubConnection) return;

    try {
      this.connectionStatus.value = 'connecting';
      await this.hubConnection.start();
      this.connectionStatus.value = 'connected';
      this.lastError.value = null;
      console.log('[OfficeSignalR] Conexión establecida con éxito.');
    } catch (err: any) {
      console.error('[OfficeSignalR] Error al conectar:', err);
      this.connectionStatus.value = 'disconnected';
      this.lastError.value = err?.message || 'Error de conexión con el backend de .NET';
      
      // Reintentar en 3 segundos si falla el primer intento
      setTimeout(() => {
        if (this.connectionStatus.value === 'disconnected') {
          this.start();
        }
      }, 3000);
    }
  }

  public async moveEntity(id: string, x: number, y: number, state?: string): Promise<void> {
    // Actualización optimista local
    const entity = this.entities.value.find((e) => e.id === id);
    if (entity) {
      entity.x = x;
      entity.y = y;
      entity.targetX = x;
      entity.targetY = y;
      if (state) entity.state = state as any;
    }

    if (this.hubConnection && this.connectionStatus.value === 'connected') {
      try {
        await this.hubConnection.invoke('MoveEntity', id, x, y, state || null);
      } catch (err) {
        console.error('[OfficeSignalR] Error invocando MoveEntity:', err);
      }
    }
  }

  public async createEntity(entity: Partial<OfficeEntity>): Promise<OfficeEntity | null> {
    if (!this.hubConnection || this.connectionStatus.value !== 'connected') {
      console.warn('[OfficeSignalR] No hay conexión activa para crear la entidad.');
      return null;
    }

    try {
      return await this.hubConnection.invoke('CreateEntity', entity);
    } catch (err) {
      console.error('[OfficeSignalR] Error invocando CreateEntity:', err);
      return null;
    }
  }

  public async triggerChaos(type: ChaosType, durationSeconds = 15): Promise<void> {
    if (!this.hubConnection || this.connectionStatus.value !== 'connected') {
      console.warn('[OfficeSignalR] No conectado para activar el Caos.');
      return;
    }

    try {
      await this.hubConnection.invoke('TriggerChaos', type, durationSeconds);
    } catch (err) {
      console.error('[OfficeSignalR] Error invocando TriggerChaos:', err);
    }
  }

  public async stop(): Promise<void> {
    if (this.hubConnection) {
      await this.hubConnection.stop();
      this.connectionStatus.value = 'disconnected';
    }
  }
}

// Instancia singleton para compartir en la aplicación
export const officeSignalR = new OfficeSignalRService();
