import type { GameRules } from '../engine/types';
import type { ClientIntent, ConnectionStatus, ServerMessage } from './protocol';

// Updated automatically when deploying worker/ to Cloudflare Workers
export const DEFAULT_WORKER_WS_URL =
  'wss://tien-len-worker.duongnhatminh19052005.workers.dev';

const CREATE_CONNECT_TIMEOUT_MS = 5_000;
const JOIN_CONNECT_TIMEOUT_MS = 8_000;
const HEARTBEAT_INTERVAL_MS = 5_000;
const HEARTBEAT_TIMEOUT_MS = 15_000;
const RECONNECT_DELAYS_MS = [1000, 2000, 3000, 5000, 5000, 5000];

export function resolveWorkerWsUrl(roomCode: string): string {
  const configured = (
    (import.meta.env.VITE_WS_SERVER_URL as string | undefined) ?? ''
  ).trim();
  const base = configured || DEFAULT_WORKER_WS_URL;
  if (!base) {
    throw new Error('Chưa cấu hình địa chỉ máy chủ WebSocket.');
  }

  let normalized = base.replace(/\/+$/, '');
  if (normalized.startsWith('https://')) {
    normalized = `wss://${normalized.slice('https://'.length)}`;
  } else if (normalized.startsWith('http://')) {
    normalized = `ws://${normalized.slice('http://'.length)}`;
  } else if (!normalized.startsWith('ws://') && !normalized.startsWith('wss://')) {
    normalized = `wss://${normalized}`;
  }

  return `${normalized}/ws/${encodeURIComponent(roomCode.toUpperCase())}`;
}

export interface RoomConnectParams {
  mode: 'create' | 'join';
  roomCode: string;
  playerId: string;
  nickname: string;
  avatar: string;
  initialRules?: GameRules;
  onStatusChange: (status: ConnectionStatus, error?: string) => void;
  onMessage: (msg: ServerMessage) => void;
  onRoomTaken?: () => void;
}

export class RoomSocketClient {
  private ws: WebSocket | null = null;
  private params: RoomConnectParams | null = null;
  private destroyed = false;
  private wasEverJoined = false;
  private handshakeSettled = false;
  private reconnectAttempts = 0;
  private lastPongMs = 0;
  private lifecycleBound = false;

  private connectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;

  connect(params: RoomConnectParams): void {
    this.params = params;
    this.destroyed = false;
    this.wasEverJoined = false;
    this.reconnectAttempts = 0;
    this.bindLifecycleListeners();
    this.openSocket();
  }

  private handleVisibilityOrOnline = (): void => {
    if (this.destroyed || !this.params || !this.wasEverJoined) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    const ws = this.ws;
    const isStale =
      !ws ||
      ws.readyState === WebSocket.CLOSED ||
      ws.readyState === WebSocket.CLOSING ||
      Date.now() - this.lastPongMs > HEARTBEAT_TIMEOUT_MS;

    if (isStale) {
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.reconnectAttempts = 0;
      this.openSocket();
    } else if (ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'PING', ts: Date.now() });
    }
  };

  private bindLifecycleListeners(): void {
    if (
      this.lifecycleBound ||
      typeof window === 'undefined' ||
      typeof document === 'undefined'
    ) {
      return;
    }
    this.lifecycleBound = true;
    document.addEventListener(
      'visibilitychange',
      this.handleVisibilityOrOnline,
    );
    window.addEventListener('online', this.handleVisibilityOrOnline);
  }

  private unbindLifecycleListeners(): void {
    if (
      !this.lifecycleBound ||
      typeof window === 'undefined' ||
      typeof document === 'undefined'
    ) {
      return;
    }
    this.lifecycleBound = false;
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityOrOnline,
    );
    window.removeEventListener('online', this.handleVisibilityOrOnline);
  }

  private clearTimers(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearSocket(): void {
    if (!this.ws) return;
    this.ws.onopen = null;
    this.ws.onmessage = null;
    this.ws.onerror = null;
    this.ws.onclose = null;
    try {
      if (
        this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING
      ) {
        this.ws.close(1000, 'Client disconnect');
      }
    } catch {
      // ignore close error
    }
    this.ws = null;
  }

  private openSocket(): void {
    if (this.destroyed || !this.params) return;
    const p = this.params;

    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.clearSocket();
    this.handshakeSettled = false;

    let url: string;
    try {
      url = resolveWorkerWsUrl(p.roomCode);
    } catch {
      if (p.mode === 'create') {
        p.onStatusChange(
          'offline',
          'Không thể kết nối máy chủ online — bạn đang ở chế độ Offline / Chơi với Bot.',
        );
      } else {
        p.onStatusChange(
          'error',
          `Không thể kết nối tới phòng "${p.roomCode}". Vui lòng thử lại sau.`,
        );
      }
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.handleTransportDrop();
      return;
    }
    this.ws = ws;

    const connectTimeoutMs =
      p.mode === 'join' ? JOIN_CONNECT_TIMEOUT_MS : CREATE_CONNECT_TIMEOUT_MS;

    this.connectTimer = window.setTimeout(() => {
      if (this.destroyed || this.ws !== ws || this.handshakeSettled) return;
      this.clearSocket();
      this.handleTransportDrop();
    }, connectTimeoutMs);

    ws.onopen = () => {
      if (this.destroyed || this.ws !== ws) return;
      this.lastPongMs = Date.now();
      this.startHeartbeat(ws);

      const joinIntent: ClientIntent =
        p.mode === 'create'
          ? {
              type: 'CREATE_ROOM',
              playerId: p.playerId,
              nickname: p.nickname,
              avatar: p.avatar,
              initialRules: p.initialRules,
            }
          : {
              type: 'JOIN_ROOM',
              playerId: p.playerId,
              nickname: p.nickname,
              avatar: p.avatar,
            };
      this.send(joinIntent);
    };

    ws.onmessage = (event) => {
      if (this.destroyed || this.ws !== ws || typeof event.data !== 'string') {
        return;
      }
      let msg: ServerMessage;
      try {
        msg = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'PONG') {
        this.lastPongMs = Date.now();
        return;
      }

      if (msg.type === 'JOIN_ACCEPTED') {
        this.handshakeSettled = true;
        this.wasEverJoined = true;
        this.reconnectAttempts = 0;
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        p.onStatusChange('online');
        p.onMessage(msg);
        return;
      }

      if (msg.type === 'ROOM_TAKEN') {
        this.handshakeSettled = true;
        this.destroy();
        p.onRoomTaken?.();
        return;
      }

      if (msg.type === 'JOIN_REJECTED') {
        this.handshakeSettled = true;
        this.destroy();
        p.onStatusChange('error', msg.reason);
        p.onMessage(msg);
        return;
      }

      if (msg.type === 'HOST_CLOSING') {
        this.handshakeSettled = true;
        this.destroy();
        p.onMessage(msg);
        return;
      }

      p.onMessage(msg);
    };

    ws.onerror = () => {
      if (this.destroyed || this.ws !== ws) return;
      try {
        ws.close();
      } catch {
        // ignore
      }
    };

    ws.onclose = (event) => {
      if (this.destroyed || this.ws !== ws) return;
      if (this.connectTimer !== null) {
        window.clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (this.heartbeatTimer !== null) {
        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      this.ws = null;
      this.handleTransportDrop(event.code);
    };
  }

  private startHeartbeat(ws: WebSocket): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = window.setInterval(() => {
      if (this.destroyed || this.ws !== ws) return;
      if (Date.now() - this.lastPongMs > HEARTBEAT_TIMEOUT_MS) {
        try {
          ws.close(4000, 'Heartbeat timeout');
        } catch {
          // ignore
        }
        return;
      }
      this.send({ type: 'PING', ts: Date.now() });
    }, HEARTBEAT_INTERVAL_MS);
  }

  private handleTransportDrop(closeCode?: number): void {
    if (this.destroyed || !this.params) return;
    const p = this.params;

    if (!this.wasEverJoined) {
      if (p.mode === 'join' && closeCode === 4004) {
        this.destroy();
        p.onStatusChange(
          'error',
          `Không tìm thấy phòng "${p.roomCode}". Kiểm tra lại mã phòng hoặc bảo chủ phòng tạo phòng trước.`,
        );
        return;
      }
      if (p.mode === 'create') {
        this.destroy();
        p.onStatusChange(
          'offline',
          'Không thể kết nối máy chủ online — bạn đang ở chế độ Offline / Chơi với Bot.',
        );
      } else {
        this.destroy();
        p.onStatusChange(
          'error',
          `Không thể kết nối tới phòng "${p.roomCode}". Kiểm tra lại mã phòng hoặc thử lại.`,
        );
      }
      return;
    }

    if (this.reconnectAttempts >= RECONNECT_DELAYS_MS.length) {
      this.destroy();
      p.onStatusChange(
        'error',
        'Mất kết nối tới máy chủ phòng. Vui lòng kiểm tra mạng và thử lại.',
      );
      return;
    }

    const delay = RECONNECT_DELAYS_MS[this.reconnectAttempts];
    this.reconnectAttempts += 1;
    p.onStatusChange('reconnecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  send(intent: ClientIntent): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(intent));
      return true;
    } catch {
      return false;
    }
  }

  leaveAndDestroy(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wasEverJoined) {
      try {
        this.ws.send(
          JSON.stringify({ type: 'LEAVE_ROOM' } satisfies ClientIntent),
        );
      } catch {
        // ignore
      }
    }
    this.destroy();
  }

  destroy(): void {
    this.destroyed = true;
    this.unbindLifecycleListeners();
    this.clearTimers();
    this.clearSocket();
  }
}
