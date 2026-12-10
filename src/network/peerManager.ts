import Peer, { type DataConnection } from 'peerjs';
import type { SanitizedRoomState, SeatIndex } from '../engine/types';
import {
  ROOM_PEER_PREFIX,
  type ClientIntent,
  type ConnectionStatus,
  type HostMessage,
} from './protocol';

const PEER_OPTIONS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};

export interface HostCallbacks {
  onStatusChange: (status: ConnectionStatus, error?: string) => void;
  onHostIdTaken: () => void;
  onGuestIntent: (
    peerId: string,
    seatIndex: SeatIndex | null,
    intent: ClientIntent,
    reply: (msg: HostMessage) => void,
    bindSeat: (seat: SeatIndex) => void,
  ) => void;
  onGuestDisconnected: (seatIndex: SeatIndex) => void;
}

export interface GuestCallbacks {
  onStatusChange: (status: ConnectionStatus, error?: string) => void;
  onHostMessage: (msg: HostMessage) => void;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export class PeerManager {
  private peer: Peer | null = null;
  private mode: 'host' | 'guest' | null = null;
  private destroyed = false;

  // Host state
  private guestConnections = new Map<string, DataConnection>();
  private peerIdToSeat = new Map<string, SeatIndex>();

  // Guest state
  private hostConn: DataConnection | null = null;
  private guestJoinPayload: {
    roomCode: string;
    playerId: string;
    nickname: string;
    avatar: string;
  } | null = null;
  private guestCallbacks: GuestCallbacks | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private lastPongAt = 0;
  private wasEverJoined = false;

  private safeSend(conn: DataConnection | null | undefined, msg: HostMessage | ClientIntent): void {
    if (!conn || !conn.open) return;
    try {
      conn.send(msg);
    } catch {
      // ignore transient DataChannel errors
    }
  }

  startHost(roomCode: string, callbacks: HostCallbacks): void {
    this.destroy();
    this.destroyed = false;
    this.mode = 'host';
    callbacks.onStatusChange('connecting');

    let peer: Peer;
    try {
      peer = new Peer(`${ROOM_PEER_PREFIX}${roomCode}`, PEER_OPTIONS);
    } catch {
      callbacks.onStatusChange('offline', 'Không thể khởi tạo WebRTC (chế độ ngoại tuyến).');
      return;
    }

    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      callbacks.onStatusChange('online');
    });

    peer.on('disconnected', () => {
      if (this.destroyed) return;
      callbacks.onStatusChange('reconnecting');
      try {
        peer.reconnect();
      } catch {
        // ignore
      }
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      const errType = (err as { type?: string }).type ?? '';
      if (errType === 'unavailable-id') {
        callbacks.onHostIdTaken();
        return;
      }
      if (errType === 'network' || errType === 'server-error' || errType === 'socket-error') {
        callbacks.onStatusChange(
          'offline',
          'Mất kết nối máy chủ tín hiệu, bạn vẫn có thể chơi với Bot.',
        );
        return;
      }
      callbacks.onStatusChange('offline', err.message || 'Lỗi kết nối P2P.');
    });

    peer.on('connection', (conn) => {
      if (this.destroyed) {
        conn.close();
        return;
      }
      this.guestConnections.set(conn.peer, conn);

      conn.on('data', (raw) => {
        if (!isObjectRecord(raw) || typeof raw.type !== 'string') return;
        const intent = raw as unknown as ClientIntent;

        if (intent.type === 'PING') {
          this.safeSend(conn, { type: 'PONG', ts: intent.ts });
          return;
        }

        const seat = this.peerIdToSeat.get(conn.peer) ?? null;
        callbacks.onGuestIntent(
          conn.peer,
          seat,
          intent,
          (msg) => this.safeSend(conn, msg),
          (boundSeat) => {
            // Unbind any stale peerId on the same seat
            for (const [pid, sIdx] of this.peerIdToSeat.entries()) {
              if (sIdx === boundSeat && pid !== conn.peer) {
                this.peerIdToSeat.delete(pid);
              }
            }
            this.peerIdToSeat.set(conn.peer, boundSeat);
          },
        );
      });

      const handleDisconnect = () => {
        const seat = this.peerIdToSeat.get(conn.peer);
        this.guestConnections.delete(conn.peer);
        if (seat !== undefined) {
          this.peerIdToSeat.delete(conn.peer);
          callbacks.onGuestDisconnected(seat);
        }
      };

      conn.on('close', handleDisconnect);
      conn.on('error', handleDisconnect);
    });
  }

  broadcastHostStates(getStateForSeat: (seat: SeatIndex) => SanitizedRoomState): void {
    if (this.mode !== 'host') return;
    for (const [peerId, seat] of this.peerIdToSeat.entries()) {
      const conn = this.guestConnections.get(peerId);
      if (conn && conn.open) {
        this.safeSend(conn, {
          type: 'STATE_SYNC',
          state: getStateForSeat(seat),
        });
      }
    }
  }

  broadcastHostMessage(msg: HostMessage): void {
    if (this.mode !== 'host') return;
    for (const [peerId] of this.peerIdToSeat.entries()) {
      const conn = this.guestConnections.get(peerId);
      if (conn && conn.open) {
        this.safeSend(conn, msg);
      }
    }
  }

  joinRoom(
    roomCode: string,
    playerId: string,
    nickname: string,
    avatar: string,
    callbacks: GuestCallbacks,
  ): void {
    this.destroy();
    this.destroyed = false;
    this.mode = 'guest';
    this.reconnectAttempts = 0;
    this.wasEverJoined = false;
    this.guestJoinPayload = { roomCode, playerId, nickname, avatar };
    this.guestCallbacks = callbacks;
    callbacks.onStatusChange('connecting');

    this.openGuestPeer();
  }

  private openGuestPeer(): void {
    if (this.destroyed || !this.guestJoinPayload || !this.guestCallbacks) return;

    const { roomCode, playerId } = this.guestJoinPayload;
    const callbacks = this.guestCallbacks;
    const rand = Math.random().toString(36).slice(2, 6);
    const guestId = `tl-guest-${roomCode}-${playerId.slice(0, 6)}-${rand}`;

    let peer: Peer;
    try {
      peer = new Peer(guestId, PEER_OPTIONS);
    } catch {
      callbacks.onStatusChange('error', 'Trình duyệt không hỗ trợ WebRTC.');
      return;
    }

    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.connectToHost();
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      const errType = (err as { type?: string }).type ?? '';
      if (errType === 'peer-unavailable') {
        if (this.wasEverJoined && this.reconnectAttempts < 5) {
          this.scheduleGuestReconnect();
          return;
        }
        callbacks.onStatusChange(
          'error',
          `Không tìm thấy phòng "${roomCode}". Kiểm tra lại mã phòng hoặc hỏi Chủ phòng.`,
        );
        return;
      }
      this.scheduleGuestReconnect(err.message);
    });

    peer.on('disconnected', () => {
      if (this.destroyed) return;
      if (!this.hostConn || !this.hostConn.open) {
        this.scheduleGuestReconnect();
      }
    });
  }

  private connectToHost(): void {
    if (
      this.destroyed ||
      !this.peer ||
      !this.guestJoinPayload ||
      !this.guestCallbacks
    ) {
      return;
    }

    const { roomCode, playerId, nickname, avatar } = this.guestJoinPayload;
    const callbacks = this.guestCallbacks;

    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
    }

    const conn = this.peer.connect(`${ROOM_PEER_PREFIX}${roomCode}`, {
      reliable: true,
      serialization: 'json',
    });
    this.hostConn = conn;

    this.connectTimeoutTimer = window.setTimeout(() => {
      if (this.destroyed) return;
      if (!conn.open) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        this.scheduleGuestReconnect('Kết nối quá thời gian, đang thử lại...');
      }
    }, 9000);

    conn.on('open', () => {
      if (this.destroyed) return;
      if (this.connectTimeoutTimer !== null) {
        window.clearTimeout(this.connectTimeoutTimer);
        this.connectTimeoutTimer = null;
      }
      this.reconnectAttempts = 0;
      this.lastPongAt = Date.now();
      this.safeSend(conn, {
        type: 'JOIN_ROOM',
        playerId,
        nickname,
        avatar,
      });
      this.startHeartbeat();
    });

    conn.on('data', (raw) => {
      if (this.destroyed || !isObjectRecord(raw) || typeof raw.type !== 'string') {
        return;
      }
      const msg = raw as unknown as HostMessage;
      if (msg.type === 'PONG') {
        this.lastPongAt = Date.now();
        return;
      }
      if (msg.type === 'JOIN_ACCEPTED') {
        this.wasEverJoined = true;
        callbacks.onStatusChange('online');
      }
      if (msg.type === 'JOIN_REJECTED') {
        callbacks.onStatusChange('error', msg.reason);
      }
      if (msg.type === 'HOST_CLOSING') {
        callbacks.onStatusChange('error', msg.reason);
      }
      callbacks.onHostMessage(msg);
    });

    const handleDrop = () => {
      if (this.destroyed) return;
      this.stopHeartbeat();
      if (this.wasEverJoined) {
        this.scheduleGuestReconnect();
      }
    };

    conn.on('close', handleDrop);
    conn.on('error', handleDrop);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.destroyed || !this.hostConn || !this.hostConn.open) return;
      if (Date.now() - this.lastPongAt > 16_000) {
        try {
          this.hostConn.close();
        } catch {
          // ignore
        }
        this.scheduleGuestReconnect();
        return;
      }
      this.safeSend(this.hostConn, { type: 'PING', ts: Date.now() });
    }, 5000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleGuestReconnect(reason?: string): void {
    if (this.destroyed || !this.guestCallbacks) return;
    if (this.reconnectTimer !== null) return;

    if (this.reconnectAttempts >= 5) {
      this.guestCallbacks.onStatusChange(
        'error',
        reason || 'Không thể kết nối lại tới Chủ phòng.',
      );
      return;
    }

    const delay = Math.min(8000, 1000 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.guestCallbacks.onStatusChange('reconnecting', reason);

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed) return;
      if (this.peer && !this.peer.destroyed && !this.peer.disconnected) {
        this.connectToHost();
      } else {
        if (this.peer) {
          try {
            this.peer.destroy();
          } catch {
            // ignore
          }
          this.peer = null;
        }
        this.openGuestPeer();
      }
    }, delay);
  }

  sendGuestIntent(intent: ClientIntent): void {
    if (this.mode !== 'guest') return;
    this.safeSend(this.hostConn, intent);
  }

  destroy(): void {
    this.destroyed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.mode === 'host') {
      this.broadcastHostMessage({
        type: 'HOST_CLOSING',
        reason: 'Chủ phòng đã đóng bàn chơi.',
      });
    }
    for (const conn of this.guestConnections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConnections.clear();
    this.peerIdToSeat.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.mode = null;
  }
}
