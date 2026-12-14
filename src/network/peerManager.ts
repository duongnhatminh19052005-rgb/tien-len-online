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
    ],
  },
};

const SIGNALING_OPEN_TIMEOUT_MS = 4000;
const INITIAL_GUEST_JOIN_TIMEOUT_MS = 5500;
const RECONNECT_GUEST_JOIN_TIMEOUT_MS = 9000;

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
  private hostOpenTimeoutTimer: number | null = null;

  // Guest state
  private hostConn: DataConnection | null = null;
  private guestJoinPayload: {
    roomCode: string;
    playerId: string;
    nickname: string;
    avatar: string;
  } | null = null;
  private guestCallbacks: GuestCallbacks | null = null;
  private guestOpenTimeoutTimer: number | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private lastPongAt = 0;
  private wasEverJoined = false;

  private clearOpenTimeouts(): void {
    if (this.hostOpenTimeoutTimer !== null) {
      window.clearTimeout(this.hostOpenTimeoutTimer);
      this.hostOpenTimeoutTimer = null;
    }
    if (this.guestOpenTimeoutTimer !== null) {
      window.clearTimeout(this.guestOpenTimeoutTimer);
      this.guestOpenTimeoutTimer = null;
    }
  }

  private safeSend(
    conn: DataConnection | null | undefined,
    msg: HostMessage | ClientIntent,
  ): void {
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
      this.mode = null;
      callbacks.onStatusChange(
        'offline',
        'Không thể khởi tạo WebRTC — bạn đang ở chế độ Offline / Chơi với Bot.',
      );
      return;
    }

    this.peer = peer;
    let opened = false;

    this.hostOpenTimeoutTimer = window.setTimeout(() => {
      this.hostOpenTimeoutTimer = null;
      if (this.destroyed || opened) return;
      // Clean up stalled peer without sending HOST_CLOSING
      this.mode = null;
      if (this.peer === peer) {
        this.peer = null;
      }
      try {
        peer.destroy();
      } catch {
        // ignore
      }
      callbacks.onStatusChange(
        'offline',
        'Máy chủ kết nối online phản hồi chậm — chuyển sang chế độ Offline / Chơi với Bot.',
      );
    }, SIGNALING_OPEN_TIMEOUT_MS);

    try {
      peer.on('open', () => {
        opened = true;
        if (this.hostOpenTimeoutTimer !== null) {
          window.clearTimeout(this.hostOpenTimeoutTimer);
          this.hostOpenTimeoutTimer = null;
        }
        if (this.destroyed) return;
        callbacks.onStatusChange('online');
      });

      peer.on('disconnected', () => {
        if (this.destroyed || !opened) return;
        callbacks.onStatusChange('reconnecting');
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      });

      peer.on('error', (err) => {
        if (this.hostOpenTimeoutTimer !== null) {
          window.clearTimeout(this.hostOpenTimeoutTimer);
          this.hostOpenTimeoutTimer = null;
        }
        if (this.destroyed) return;
        const errType = (err as { type?: string }).type ?? '';
        if (errType === 'unavailable-id') {
          callbacks.onHostIdTaken();
          return;
        }
        if (
          errType === 'network' ||
          errType === 'server-error' ||
          errType === 'socket-error' ||
          errType === 'webrtc'
        ) {
          callbacks.onStatusChange(
            'offline',
            'Không thể kết nối máy chủ P2P, bạn vẫn có thể chơi với Bot.',
          );
          return;
        }
        callbacks.onStatusChange(
          'offline',
          err.message || 'Kết nối P2P tạm gián đoạn — chuyển sang chế độ Offline.',
        );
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
    } catch {
      this.clearOpenTimeouts();
      callbacks.onStatusChange(
        'offline',
        'Không thể mở kết nối P2P — bạn đang ở chế độ Offline / Chơi với Bot.',
      );
    }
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

  private failInitialGuestJoin(message: string): void {
    const callbacks = this.guestCallbacks;
    this.clearOpenTimeouts();
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    this.stopHeartbeat();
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
    callbacks?.onStatusChange('error', message);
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
      callbacks.onStatusChange('error', 'Trình duyệt không hỗ trợ kết nối WebRTC.');
      return;
    }

    this.peer = peer;
    let opened = false;

    this.guestOpenTimeoutTimer = window.setTimeout(() => {
      this.guestOpenTimeoutTimer = null;
      if (this.destroyed || opened) return;
      if (!this.wasEverJoined) {
        this.failInitialGuestJoin(
          'Không thể kết nối máy chủ P2P (quá thời gian). Vui lòng thử lại hoặc Tạo Phòng chơi với Bot.',
        );
      } else {
        this.scheduleGuestReconnect('Mất kết nối máy chủ tín hiệu, đang thử lại...');
      }
    }, SIGNALING_OPEN_TIMEOUT_MS);

    try {
      peer.on('open', () => {
        opened = true;
        if (this.guestOpenTimeoutTimer !== null) {
          window.clearTimeout(this.guestOpenTimeoutTimer);
          this.guestOpenTimeoutTimer = null;
        }
        if (this.destroyed) return;
        this.connectToHost();
      });

      peer.on('error', (err) => {
        if (this.guestOpenTimeoutTimer !== null) {
          window.clearTimeout(this.guestOpenTimeoutTimer);
          this.guestOpenTimeoutTimer = null;
        }
        if (this.destroyed) return;
        const errType = (err as { type?: string }).type ?? '';
        if (errType === 'peer-unavailable') {
          if (this.wasEverJoined && this.reconnectAttempts < 5) {
            this.scheduleGuestReconnect();
            return;
          }
          this.failInitialGuestJoin(
            `Không tìm thấy phòng "${roomCode}". Hãy kiểm tra lại mã 4 ký tự hoặc nhờ Chủ phòng mở phòng.`,
          );
          return;
        }

        if (!this.wasEverJoined) {
          if (
            errType === 'network' ||
            errType === 'server-error' ||
            errType === 'socket-error' ||
            errType === 'webrtc'
          ) {
            this.failInitialGuestJoin(
              'Không thể kết nối máy chủ P2P. Kiểm tra mạng hoặc thử Tạo Phòng mới.',
            );
          } else {
            this.failInitialGuestJoin(
              err.message || `Không thể vào phòng "${roomCode}". Vui lòng thử lại.`,
            );
          }
          return;
        }

        this.scheduleGuestReconnect(err.message);
      });

      peer.on('disconnected', () => {
        if (this.destroyed) return;
        if (!this.wasEverJoined) {
          this.failInitialGuestJoin(
            'Mất kết nối khi đang vào phòng. Vui lòng thử lại.',
          );
          return;
        }
        if (!this.hostConn || !this.hostConn.open) {
          this.scheduleGuestReconnect();
        }
      });
    } catch {
      this.failInitialGuestJoin('Lỗi khởi tạo kết nối P2P. Vui lòng thử lại.');
    }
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

    let conn: DataConnection;
    try {
      conn = this.peer.connect(`${ROOM_PEER_PREFIX}${roomCode}`, {
        reliable: true,
        serialization: 'json',
      });
    } catch {
      this.failInitialGuestJoin(
        `Không thể kết nối tới phòng "${roomCode}". Vui lòng thử lại.`,
      );
      return;
    }

    this.hostConn = conn;
    const timeoutMs = this.wasEverJoined
      ? RECONNECT_GUEST_JOIN_TIMEOUT_MS
      : INITIAL_GUEST_JOIN_TIMEOUT_MS;

    this.connectTimeoutTimer = window.setTimeout(() => {
      this.connectTimeoutTimer = null;
      if (this.destroyed) return;
      if (!this.wasEverJoined) {
        this.failInitialGuestJoin(
          `Không tìm thấy phòng "${roomCode}" hoặc Chủ phòng không phản hồi.`,
        );
        return;
      }
      if (!conn.open) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        this.scheduleGuestReconnect('Kết nối quá thời gian, đang thử lại...');
      }
    }, timeoutMs);

    conn.on('open', () => {
      if (this.destroyed) return;
      if (this.wasEverJoined && this.connectTimeoutTimer !== null) {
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
        if (this.connectTimeoutTimer !== null) {
          window.clearTimeout(this.connectTimeoutTimer);
          this.connectTimeoutTimer = null;
        }
        this.wasEverJoined = true;
        callbacks.onStatusChange('online');
      }
      if (msg.type === 'JOIN_REJECTED') {
        if (this.connectTimeoutTimer !== null) {
          window.clearTimeout(this.connectTimeoutTimer);
          this.connectTimeoutTimer = null;
        }
        callbacks.onStatusChange('error', msg.reason);
      }
      if (msg.type === 'HOST_CLOSING') {
        if (this.connectTimeoutTimer !== null) {
          window.clearTimeout(this.connectTimeoutTimer);
          this.connectTimeoutTimer = null;
        }
        callbacks.onStatusChange('error', msg.reason);
      }
      callbacks.onHostMessage(msg);
    });

    const handleDrop = () => {
      if (this.destroyed) return;
      this.stopHeartbeat();
      if (this.wasEverJoined) {
        this.scheduleGuestReconnect();
      } else {
        this.failInitialGuestJoin(
          `Kết nối tới phòng "${roomCode}" bị ngắt. Kiểm tra mã phòng và thử lại.`,
        );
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
    this.clearOpenTimeouts();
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
