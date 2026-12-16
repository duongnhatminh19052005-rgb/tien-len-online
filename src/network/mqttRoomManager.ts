import { connect, type IClientOptions } from 'mqtt';
import {
  getRoomTopics,
  MQTT_BROKERS,
  MQTT_TOPIC_PREFIX,
  type ConnectionStatus,
  type GuestActionInput,
  type GuestActionMessage,
  type GuestActionType,
  type MqttPresencePayload,
  type MqttPrivateHandPayload,
  type MqttRoomStatePayload,
} from './protocol';

export const BROKER_CONNECT_TIMEOUT_MS = 3500;
export const GUEST_HANDSHAKE_TIMEOUT_MS = 3200;
export const GUEST_JOIN_RESEND_MS = 1500;
export const HOST_OFFLINE_GRACE_MS = 15_000;

const MAX_RECONNECT_ATTEMPTS = 6;
const MAX_SEEN_ACTION_KEYS = 64;

const VALID_ACTION_TYPES = new Set<GuestActionType>([
  'JOIN',
  'PLAY_CARDS',
  'PASS_TURN',
  'SEND_EMOTE',
  'SEND_TAUNT',
  'TOGGLE_READY',
  'LEAVE_ROOM',
]);

const textDecoder = new TextDecoder();

export interface MqttClientLike {
  readonly connected: boolean;
  on(event: 'connect', cb: () => void): unknown;
  on(
    event: 'message',
    cb: (
      topic: string,
      payload: Uint8Array | string,
      packet: { retain?: boolean },
    ) => void,
  ): unknown;
  on(event: 'error', cb: (err: Error) => void): unknown;
  on(event: 'close', cb: () => void): unknown;
  on(event: 'offline', cb: () => void): unknown;
  subscribe(
    topicObject: string | string[],
    opts: { qos: 0 | 1 },
    cb?: (err: Error | null) => void,
  ): unknown;
  publish(
    topic: string,
    message: string,
    opts?: { qos?: 0 | 1; retain?: boolean },
    cb?: (err?: Error) => void,
  ): unknown;
  end(force?: boolean, cb?: () => void): unknown;
}

export type MqttConnector = (url: string, opts: IClientOptions) => MqttClientLike;

export interface MqttRoomManagerOptions {
  connector?: MqttConnector;
  brokers?: readonly string[];
  brokerConnectTimeoutMs?: number;
  guestHandshakeTimeoutMs?: number;
  guestJoinResendMs?: number;
  hostOfflineGraceMs?: number;
}

export interface MqttHostCallbacks {
  onStatusChange: (status: ConnectionStatus, error?: string) => void;
  onConnected: (sessionId: string, brokerUrl: string) => void;
  onGuestAction: (action: GuestActionMessage) => void;
  onGuestPresence: (playerId: string, online: boolean) => void;
}

export interface MqttGuestCallbacks {
  onStatusChange: (status: ConnectionStatus, error?: string) => void;
  onRoomState: (state: MqttRoomStatePayload) => void;
  onPrivateHand: (
    hand: Extract<MqttPrivateHandPayload, { status: 'ACCEPTED' }>,
  ) => void;
  onJoinRejected: (reason: string) => void;
  onHostClosing: (reason: string) => void;
}

function defaultConnector(url: string, opts: IClientOptions): MqttClientLike {
  return connect(url, opts) as unknown as MqttClientLike;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function decodePayload(payload: Uint8Array | string): string {
  if (typeof payload === 'string') return payload;
  return textDecoder.decode(payload);
}

function makeClientId(role: 'host' | 'guest', roomCode: string): string {
  const tag = role === 'host' ? 'h' : 'g';
  const suffix = Math.random().toString(36).slice(2, 10);
  return `tl_${tag}_${roomCode}_${suffix}`;
}

function createSessionId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isValidGuestAction(value: unknown): value is GuestActionMessage {
  if (!isObjectRecord(value)) return false;
  if (
    typeof value.type !== 'string' ||
    !VALID_ACTION_TYPES.has(value.type as GuestActionType)
  ) {
    return false;
  }
  if (typeof value.playerId !== 'string' || value.playerId.length === 0) {
    return false;
  }
  if (!isObjectRecord(value.payload)) return false;
  if (typeof value.timestamp !== 'number' || !Number.isFinite(value.timestamp)) {
    return false;
  }
  return true;
}

function isValidPresence(value: unknown): value is MqttPresencePayload {
  if (!isObjectRecord(value)) return false;
  if (typeof value.playerId !== 'string' || value.playerId.length === 0) {
    return false;
  }
  if (value.role !== 'host' && value.role !== 'guest') return false;
  if (typeof value.online !== 'boolean') return false;
  return true;
}

function isValidRoomState(value: unknown): value is MqttRoomStatePayload {
  if (!isObjectRecord(value)) return false;
  if (!isObjectRecord(value.meta) || !Array.isArray(value.seats) || !isObjectRecord(value.publicState)) {
    return false;
  }
  return (
    typeof value.meta.roomCode === 'string' &&
    typeof value.meta.sessionId === 'string'
  );
}

function isValidPrivateHand(value: unknown): value is MqttPrivateHandPayload {
  if (!isObjectRecord(value)) return false;
  if (value.status !== 'ACCEPTED' && value.status !== 'REJECTED') return false;
  if (typeof value.sessionId !== 'string' || typeof value.playerId !== 'string') {
    return false;
  }
  return true;
}

function endClientQuietly(client: MqttClientLike | null | undefined, force = true): void {
  if (!client) return;
  try {
    client.end(force);
  } catch {
    // ignore close errors
  }
}

export class MqttRoomManager {
  private readonly connector: MqttConnector;
  private readonly brokers: readonly string[];
  private readonly brokerConnectTimeoutMs: number;
  private readonly guestHandshakeTimeoutMs: number;
  private readonly guestJoinResendMs: number;
  private readonly hostOfflineGraceMs: number;

  private client: MqttClientLike | null = null;
  private mode: 'host' | 'guest' | null = null;
  private destroyed = false;

  private roomCode: string | null = null;
  private activeBrokerUrl: string | null = null;
  private sessionId = '';
  private reconnectAttempts = 0;

  // Timers
  private connectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private handshakeTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private joinResendTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private hostOfflineGraceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  // Host state
  private hostPlayerId: string | null = null;
  private hostCallbacks: MqttHostCallbacks | null = null;
  private seenActionKeys = new Set<string>();
  private knownGuestHandIds = new Set<string>();
  private lastPublishedState: MqttRoomStatePayload | null = null;

  // Guest state
  private guestInfo: {
    playerId: string;
    nickname: string;
    avatar: string;
  } | null = null;
  private guestCallbacks: MqttGuestCallbacks | null = null;
  private wasEverJoined = false;
  private activeSessionId: string | null = null;
  private latestGuestState: MqttRoomStatePayload | null = null;
  private anyBrokerConnected = false;
  private lastActionTs = 0;

  constructor(options: MqttRoomManagerOptions = {}) {
    this.connector = options.connector ?? defaultConnector;
    this.brokers = options.brokers ?? MQTT_BROKERS;
    this.brokerConnectTimeoutMs =
      options.brokerConnectTimeoutMs ?? BROKER_CONNECT_TIMEOUT_MS;
    this.guestHandshakeTimeoutMs =
      options.guestHandshakeTimeoutMs ?? GUEST_HANDSHAKE_TIMEOUT_MS;
    this.guestJoinResendMs =
      options.guestJoinResendMs ?? GUEST_JOIN_RESEND_MS;
    this.hostOfflineGraceMs =
      options.hostOfflineGraceMs ?? HOST_OFFLINE_GRACE_MS;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getActiveBroker(): string | null {
    return this.activeBrokerUrl;
  }

  private clearAllTimers(): void {
    if (this.connectTimer !== null) {
      globalThis.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.handshakeTimer !== null) {
      globalThis.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    if (this.joinResendTimer !== null) {
      globalThis.clearTimeout(this.joinResendTimer);
      this.joinResendTimer = null;
    }
    if (this.hostOfflineGraceTimer !== null) {
      globalThis.clearTimeout(this.hostOfflineGraceTimer);
      this.hostOfflineGraceTimer = null;
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      globalThis.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private clearHandshakeTimers(): void {
    if (this.handshakeTimer !== null) {
      globalThis.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    if (this.joinResendTimer !== null) {
      globalThis.clearTimeout(this.joinResendTimer);
      this.joinResendTimer = null;
    }
  }

  private clearHostOfflineGraceTimer(): void {
    if (this.hostOfflineGraceTimer !== null) {
      globalThis.clearTimeout(this.hostOfflineGraceTimer);
      this.hostOfflineGraceTimer = null;
    }
  }

  startHost(
    roomCode: string,
    hostPlayerId: string,
    callbacks: MqttHostCallbacks,
  ): void {
    this.destroy();
    this.destroyed = false;
    this.mode = 'host';
    this.roomCode = roomCode;
    this.hostPlayerId = hostPlayerId;
    this.hostCallbacks = callbacks;
    this.sessionId = createSessionId();
    this.activeBrokerUrl = null;
    this.reconnectAttempts = 0;
    this.seenActionKeys.clear();
    this.knownGuestHandIds.clear();
    this.lastPublishedState = null;

    callbacks.onStatusChange('connecting');
    this.connectHostBroker(0, false);
  }

  private connectHostBroker(brokerIndex: number, isReconnect: boolean): void {
    if (
      this.destroyed ||
      this.mode !== 'host' ||
      !this.roomCode ||
      !this.hostPlayerId ||
      !this.hostCallbacks
    ) {
      return;
    }

    const callbacks = this.hostCallbacks;
    const roomCode = this.roomCode;
    const hostPlayerId = this.hostPlayerId;

    if (brokerIndex >= this.brokers.length) {
      this.mode = null;
      this.activeBrokerUrl = null;
      callbacks.onStatusChange(
        'offline',
        'Không thể kết nối máy chủ online (EMQX & HiveMQ) — bạn đang ở chế độ Offline / Chơi với Bot.',
      );
      return;
    }

    const brokerUrl = this.brokers[brokerIndex];
    const topics = getRoomTopics(roomCode);
    const willPayload: MqttPresencePayload = {
      playerId: hostPlayerId,
      role: 'host',
      sessionId: this.sessionId,
      online: false,
    };

    let client: MqttClientLike;
    try {
      client = this.connector(brokerUrl, {
        clientId: makeClientId('host', roomCode),
        protocolVersion: 4,
        clean: true,
        keepalive: 15,
        reconnectPeriod: 0,
        connectTimeout: this.brokerConnectTimeoutMs,
        will: {
          topic: topics.presence(hostPlayerId),
          payload: JSON.stringify(willPayload),
          qos: 1,
          retain: true,
        },
      });
    } catch {
      if (isReconnect) {
        this.scheduleHostReconnect();
      } else {
        this.connectHostBroker(brokerIndex + 1, false);
      }
      return;
    }

    this.client = client;
    let opened = false;
    let settled = false;

    const failInitialAttempt = () => {
      if (settled || this.destroyed || this.client !== client) return;
      settled = true;
      this.clearConnectTimer();
      this.client = null;
      endClientQuietly(client, true);
      if (isReconnect) {
        this.scheduleHostReconnect();
      } else {
        this.connectHostBroker(brokerIndex + 1, false);
      }
    };

    this.clearConnectTimer();
    this.connectTimer = globalThis.setTimeout(() => {
      this.connectTimer = null;
      if (!opened) {
        failInitialAttempt();
      }
    }, this.brokerConnectTimeoutMs);

    client.on('connect', () => {
      if (this.destroyed || this.client !== client || settled) {
        if (this.client !== client) endClientQuietly(client, true);
        return;
      }

      client.subscribe(
        [topics.action, topics.presenceWildcard],
        { qos: 1 },
        (subErr) => {
          if (this.destroyed || this.client !== client || settled) return;
          if (subErr) {
            failInitialAttempt();
            return;
          }

          settled = true;
          opened = true;
          this.clearConnectTimer();
          this.activeBrokerUrl = brokerUrl;
          this.reconnectAttempts = 0;

          const onlinePresence: MqttPresencePayload = {
            playerId: hostPlayerId,
            role: 'host',
            sessionId: this.sessionId,
            online: true,
            timestamp: Date.now(),
          };
          client.publish(
            topics.presence(hostPlayerId),
            JSON.stringify(onlinePresence),
            { qos: 1, retain: true },
          );

          callbacks.onStatusChange('online');
          callbacks.onConnected(this.sessionId, brokerUrl);
        },
      );
    });

    client.on('message', (topic, rawPayload, packet) => {
      if (this.destroyed || this.client !== client) return;
      const text = decodePayload(rawPayload).trim();
      if (!text) return;

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return;
      }

      if (topic === topics.action) {
        if (!isValidGuestAction(parsed)) return;
        if (parsed.playerId === hostPlayerId) return;

        const dedupKey = `${parsed.playerId}:${parsed.type}:${parsed.timestamp}`;
        if (this.seenActionKeys.has(dedupKey)) return;
        this.seenActionKeys.add(dedupKey);
        if (this.seenActionKeys.size > MAX_SEEN_ACTION_KEYS) {
          const oldest = this.seenActionKeys.values().next().value;
          if (oldest !== undefined) {
            this.seenActionKeys.delete(oldest);
          }
        }

        callbacks.onGuestAction(parsed);
        return;
      }

      if (topic.startsWith(`${MQTT_TOPIC_PREFIX}/${roomCode}/presence/`)) {
        if (!isValidPresence(parsed)) return;
        if (parsed.playerId === hostPlayerId || parsed.role !== 'guest') return;
        if (!isReconnect && packet.retain === true && !parsed.online) return;
        callbacks.onGuestPresence(parsed.playerId, parsed.online);
      }
    });

    const handleDrop = () => {
      if (this.destroyed || this.client !== client) return;
      if (!opened) {
        failInitialAttempt();
        return;
      }
      this.clearConnectTimer();
      this.client = null;
      endClientQuietly(client, true);
      callbacks.onStatusChange('reconnecting');
      this.scheduleHostReconnect();
    };

    client.on('error', handleDrop);
    client.on('close', handleDrop);
    client.on('offline', handleDrop);
  }

  private scheduleHostReconnect(): void {
    if (this.destroyed || this.mode !== 'host' || !this.hostCallbacks) return;
    if (this.reconnectTimer !== null) return;

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS || !this.activeBrokerUrl) {
      this.mode = null;
      this.hostCallbacks.onStatusChange(
        'offline',
        'Mất kết nối máy chủ online — chuyển sang chế độ Offline / Chơi với Bot.',
      );
      return;
    }

    const delay = Math.min(5000, 1000 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    const targetIdx = Math.max(0, this.brokers.indexOf(this.activeBrokerUrl));

    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || this.mode !== 'host') return;
      this.connectHostBroker(targetIdx, true);
    }, delay);
  }

  publishRoomState(payload: MqttRoomStatePayload): void {
    if (this.destroyed || this.mode !== 'host' || !this.client || !this.client.connected) {
      return;
    }
    if (!this.roomCode) return;
    this.lastPublishedState = payload;
    const topics = getRoomTopics(this.roomCode);
    try {
      this.client.publish(topics.state, JSON.stringify(payload), {
        qos: 1,
        retain: true,
      });
    } catch {
      // ignore transient publish errors
    }
  }

  publishPlayerHand(
    playerId: string,
    payload: MqttPrivateHandPayload,
    options?: { retain?: boolean },
  ): void {
    if (this.destroyed || this.mode !== 'host' || !this.client || !this.client.connected) {
      return;
    }
    if (!this.roomCode) return;
    const retain = options?.retain ?? payload.status === 'ACCEPTED';
    if (retain) {
      this.knownGuestHandIds.add(playerId);
    }
    const topics = getRoomTopics(this.roomCode);
    try {
      this.client.publish(topics.hand(playerId), JSON.stringify(payload), {
        qos: 1,
        retain,
      });
    } catch {
      // ignore transient publish errors
    }
  }

  joinRoom(
    roomCode: string,
    playerId: string,
    nickname: string,
    avatar: string,
    callbacks: MqttGuestCallbacks,
  ): void {
    this.destroy();
    this.destroyed = false;
    this.mode = 'guest';
    this.roomCode = roomCode;
    this.guestInfo = { playerId, nickname, avatar };
    this.guestCallbacks = callbacks;
    this.activeBrokerUrl = null;
    this.wasEverJoined = false;
    this.activeSessionId = null;
    this.latestGuestState = null;
    this.anyBrokerConnected = false;
    this.reconnectAttempts = 0;
    this.lastActionTs = 0;

    callbacks.onStatusChange('connecting');
    this.connectGuestBroker(0, false);
  }

  private nextActionTimestamp(): number {
    const now = Date.now();
    this.lastActionTs = Math.max(now, this.lastActionTs + 1);
    return this.lastActionTs;
  }

  private publishGuestJoinAction(client: MqttClientLike): void {
    if (!this.roomCode || !this.guestInfo || !client.connected) return;
    const topics = getRoomTopics(this.roomCode);
    const msg: GuestActionMessage = {
      type: 'JOIN',
      playerId: this.guestInfo.playerId,
      payload: {
        nickname: this.guestInfo.nickname,
        avatar: this.guestInfo.avatar,
      },
      timestamp: this.nextActionTimestamp(),
    };
    try {
      client.publish(topics.action, JSON.stringify(msg), {
        qos: 1,
        retain: false,
      });
    } catch {
      // ignore transient publish errors
    }
  }

  private connectGuestBroker(brokerIndex: number, isReconnect: boolean): void {
    if (
      this.destroyed ||
      this.mode !== 'guest' ||
      !this.roomCode ||
      !this.guestInfo ||
      !this.guestCallbacks
    ) {
      return;
    }

    const callbacks = this.guestCallbacks;
    const roomCode = this.roomCode;
    const { playerId } = this.guestInfo;

    if (!isReconnect && brokerIndex >= this.brokers.length) {
      this.mode = null;
      this.activeBrokerUrl = null;
      const errMsg = this.anyBrokerConnected
        ? `Không tìm thấy phòng "${roomCode}" hoặc Chủ phòng không phản hồi.`
        : 'Không thể kết nối máy chủ Online (WSS). Vui lòng kiểm tra mạng và thử lại.';
      callbacks.onStatusChange('error', errMsg);
      return;
    }

    const brokerUrl = this.brokers[brokerIndex];
    const topics = getRoomTopics(roomCode);
    const willPayload: MqttPresencePayload = {
      playerId,
      role: 'guest',
      online: false,
    };

    let client: MqttClientLike;
    try {
      client = this.connector(brokerUrl, {
        clientId: makeClientId('guest', roomCode),
        protocolVersion: 4,
        clean: true,
        keepalive: 15,
        reconnectPeriod: 0,
        connectTimeout: this.brokerConnectTimeoutMs,
        will: {
          topic: topics.presence(playerId),
          payload: JSON.stringify(willPayload),
          qos: 1,
          retain: true,
        },
      });
    } catch {
      if (isReconnect) {
        this.scheduleGuestReconnect();
      } else {
        this.connectGuestBroker(brokerIndex + 1, false);
      }
      return;
    }

    this.client = client;
    let opened = false;
    let settled = false;
    let hasLiveHandshakeAck = false;

    const failAttempt = (clearPresence: boolean) => {
      if (settled || this.destroyed || this.client !== client) return;
      settled = true;
      this.clearConnectTimer();
      this.clearHandshakeTimers();
      if (clearPresence && client.connected) {
        try {
          client.publish(topics.presence(playerId), '', { qos: 1, retain: true });
        } catch {
          // ignore
        }
      }
      this.client = null;
      endClientQuietly(client, !clearPresence);
      if (this.wasEverJoined || isReconnect) {
        this.scheduleGuestReconnect();
      } else {
        this.connectGuestBroker(brokerIndex + 1, false);
      }
    };

    this.clearConnectTimer();
    this.connectTimer = globalThis.setTimeout(() => {
      this.connectTimer = null;
      if (!opened) {
        failAttempt(false);
      }
    }, this.brokerConnectTimeoutMs);

    client.on('connect', () => {
      if (this.destroyed || this.client !== client || settled) {
        if (this.client !== client) endClientQuietly(client, true);
        return;
      }

      client.subscribe(
        [topics.state, topics.hand(playerId), topics.presenceWildcard],
        { qos: 1 },
        (subErr) => {
          if (this.destroyed || this.client !== client || settled) return;
          if (subErr) {
            failAttempt(false);
            return;
          }

          opened = true;
          this.anyBrokerConnected = true;
          this.clearConnectTimer();

          const onlinePresence: MqttPresencePayload = {
            playerId,
            role: 'guest',
            online: true,
            timestamp: Date.now(),
          };
          client.publish(
            topics.presence(playerId),
            JSON.stringify(onlinePresence),
            { qos: 1, retain: true },
          );
          this.publishGuestJoinAction(client);

          this.clearHandshakeTimers();
          this.joinResendTimer = globalThis.setTimeout(() => {
            this.joinResendTimer = null;
            if (
              this.destroyed ||
              this.client !== client ||
              hasLiveHandshakeAck
            ) {
              return;
            }
            this.publishGuestJoinAction(client);
          }, this.guestJoinResendMs);

          this.handshakeTimer = globalThis.setTimeout(() => {
            this.handshakeTimer = null;
            if (
              this.destroyed ||
              this.client !== client ||
              hasLiveHandshakeAck
            ) {
              return;
            }
            failAttempt(true);
          }, this.guestHandshakeTimeoutMs);
        },
      );
    });

    client.on('message', (topic, rawPayload, packet) => {
      if (this.destroyed || this.client !== client) return;
      const text = decodePayload(rawPayload).trim();
      if (!text) return;

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return;
      }

      if (topic === topics.state) {
        if (!isValidRoomState(parsed)) return;
        if (parsed.meta.status === 'CLOSED') {
          if (
            this.wasEverJoined &&
            (!this.activeSessionId ||
              parsed.meta.sessionId === this.activeSessionId)
          ) {
            const reason =
              parsed.meta.closedReason || 'Chủ phòng đã đóng bàn chơi.';
            this.destroy();
            callbacks.onHostClosing(reason);
          }
          return;
        }

        this.latestGuestState = parsed;
        if (
          this.wasEverJoined &&
          (!this.activeSessionId ||
            parsed.meta.sessionId === this.activeSessionId)
        ) {
          callbacks.onRoomState(parsed);
        }
        return;
      }

      if (topic === topics.hand(playerId)) {
        if (!isValidPrivateHand(parsed)) return;
        if (packet.retain === true && !hasLiveHandshakeAck) return;

        if (parsed.status === 'REJECTED') {
          this.clearConnectTimer();
          this.clearHandshakeTimers();
          this.clearHostOfflineGraceTimer();
          this.destroy();
          callbacks.onStatusChange('error', parsed.reason);
          callbacks.onJoinRejected(parsed.reason);
          return;
        }

        hasLiveHandshakeAck = true;
        settled = true;
        this.wasEverJoined = true;
        this.activeSessionId = parsed.sessionId;
        this.activeBrokerUrl = brokerUrl;
        this.reconnectAttempts = 0;
        this.clearConnectTimer();
        this.clearHandshakeTimers();
        this.clearHostOfflineGraceTimer();

        callbacks.onStatusChange('online');
        callbacks.onPrivateHand(parsed);
        if (
          this.latestGuestState &&
          this.latestGuestState.meta.sessionId === parsed.sessionId
        ) {
          callbacks.onRoomState(this.latestGuestState);
        }
        return;
      }

      if (topic.startsWith(`${MQTT_TOPIC_PREFIX}/${roomCode}/presence/`)) {
        if (!isValidPresence(parsed)) return;
        if (
          parsed.role !== 'host' ||
          !this.wasEverJoined ||
          (parsed.sessionId &&
            this.activeSessionId &&
            parsed.sessionId !== this.activeSessionId)
        ) {
          return;
        }

        if (!parsed.online) {
          if (parsed.closed) {
            const reason = parsed.reason || 'Chủ phòng đã đóng bàn chơi.';
            this.destroy();
            callbacks.onHostClosing(reason);
            return;
          }
          callbacks.onStatusChange(
            'reconnecting',
            'Chủ phòng tạm mất kết nối, đang chờ kết nối lại...',
          );
          this.clearHostOfflineGraceTimer();
          this.hostOfflineGraceTimer = globalThis.setTimeout(() => {
            this.hostOfflineGraceTimer = null;
            if (this.destroyed || this.mode !== 'guest') return;
            this.destroy();
            callbacks.onHostClosing('Chủ phòng đã mất kết nối.');
          }, this.hostOfflineGraceMs);
          return;
        }

        if (packet.retain === true) return;
        this.clearHostOfflineGraceTimer();
        callbacks.onStatusChange('online');
        this.publishGuestJoinAction(client);
      }
    });

    const handleDrop = () => {
      if (this.destroyed || this.client !== client) return;
      if (!this.wasEverJoined) {
        failAttempt(false);
        return;
      }
      this.clearConnectTimer();
      this.clearHandshakeTimers();
      this.client = null;
      endClientQuietly(client, true);
      callbacks.onStatusChange('reconnecting');
      this.scheduleGuestReconnect();
    };

    client.on('error', handleDrop);
    client.on('close', handleDrop);
    client.on('offline', handleDrop);
  }

  private scheduleGuestReconnect(): void {
    if (this.destroyed || this.mode !== 'guest' || !this.guestCallbacks) return;
    if (this.reconnectTimer !== null) return;

    if (
      this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS ||
      !this.activeBrokerUrl
    ) {
      const cb = this.guestCallbacks;
      this.destroy();
      cb.onStatusChange('error', 'Mất kết nối tới phòng chơi.');
      return;
    }

    const delay = Math.min(5000, 1000 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    const targetIdx = Math.max(0, this.brokers.indexOf(this.activeBrokerUrl));

    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || this.mode !== 'guest') return;
      this.connectGuestBroker(targetIdx, true);
    }, delay);
  }

  sendGuestAction(action: GuestActionInput): void {
    if (
      this.destroyed ||
      this.mode !== 'guest' ||
      !this.client ||
      !this.client.connected ||
      !this.roomCode ||
      !this.guestInfo
    ) {
      return;
    }
    const topics = getRoomTopics(this.roomCode);
    const fullAction: GuestActionMessage = {
      ...action,
      playerId: this.guestInfo.playerId,
      timestamp: this.nextActionTimestamp(),
    } as GuestActionMessage;

    try {
      this.client.publish(topics.action, JSON.stringify(fullAction), {
        qos: 1,
        retain: false,
      });
    } catch {
      // ignore transient publish errors
    }
  }

  leaveGracefully(): void {
    if (
      !this.destroyed &&
      this.mode === 'guest' &&
      this.client &&
      this.client.connected &&
      this.roomCode &&
      this.guestInfo
    ) {
      this.sendGuestAction({ type: 'LEAVE_ROOM', payload: {} });
      const topics = getRoomTopics(this.roomCode);
      try {
        this.client.publish(topics.presence(this.guestInfo.playerId), '', {
          qos: 1,
          retain: true,
        });
      } catch {
        // ignore
      }
    }
    this.destroy();
  }

  destroy(): void {
    if (this.destroyed && !this.client && this.mode === null) return;
    this.destroyed = true;
    this.clearAllTimers();

    const client = this.client;
    const mode = this.mode;
    const roomCode = this.roomCode;
    const hostPlayerId = this.hostPlayerId;
    const guestPlayerId = this.guestInfo?.playerId ?? null;
    const sessionId = this.sessionId;
    const guestHandIds = Array.from(this.knownGuestHandIds);
    const lastState = this.lastPublishedState;

    this.client = null;
    this.mode = null;
    this.hostCallbacks = null;
    this.guestCallbacks = null;
    this.lastPublishedState = null;
    this.knownGuestHandIds.clear();
    this.seenActionKeys.clear();

    if (!client) return;

    if (client.connected && roomCode) {
      const topics = getRoomTopics(roomCode);
      try {
        if (mode === 'host' && hostPlayerId) {
          if (lastState) {
            const closedState: MqttRoomStatePayload = {
              ...lastState,
              meta: {
                ...lastState.meta,
                status: 'CLOSED',
                closedReason: 'Chủ phòng đã đóng bàn chơi.',
                updatedAt: Date.now(),
              },
            };
            client.publish(topics.state, JSON.stringify(closedState), {
              qos: 1,
              retain: false,
            });
          }

          const closedPresence: MqttPresencePayload = {
            playerId: hostPlayerId,
            role: 'host',
            sessionId,
            online: false,
            closed: true,
            reason: 'Chủ phòng đã đóng bàn chơi.',
            timestamp: Date.now(),
          };
          client.publish(
            topics.presence(hostPlayerId),
            JSON.stringify(closedPresence),
            { qos: 1, retain: false },
          );

          // Clear retained artifacts on the broker so future sessions start clean
          client.publish(topics.state, '', { qos: 1, retain: true });
          client.publish(topics.presence(hostPlayerId), '', {
            qos: 1,
            retain: true,
          });
          for (const gId of guestHandIds) {
            client.publish(topics.hand(gId), '', { qos: 1, retain: true });
          }
        } else if (mode === 'guest' && guestPlayerId) {
          client.publish(topics.presence(guestPlayerId), '', {
            qos: 1,
            retain: true,
          });
        }
      } catch {
        // ignore publish failures during teardown
      }
    }

    try {
      client.end(false);
    } catch {
      endClientQuietly(client, true);
    }
  }
}
