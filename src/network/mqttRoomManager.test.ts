import type { IClientOptions } from 'mqtt';
import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../engine/gameEngine';
import {
  MqttRoomManager,
  type MqttClientLike,
  type MqttConnector,
} from './mqttRoomManager';
import {
  composeSanitizedRoomState,
  getRoomTopics,
  MQTT_BROKERS,
  type ConnectionStatus,
  type GuestActionMessage,
  type MqttPrivateHandPayload,
  type MqttRoomStatePayload,
} from './protocol';

function topicMatches(filter: string, topic: string): boolean {
  const filterParts = filter.split('/');
  const topicParts = topic.split('/');
  if (filterParts.length !== topicParts.length) return false;
  for (let i = 0; i < filterParts.length; i++) {
    if (filterParts[i] !== '+' && filterParts[i] !== topicParts[i]) {
      return false;
    }
  }
  return true;
}

class MockMqttClient implements MqttClientLike {
  connected = false;
  readonly options: IClientOptions;
  readonly subscriptions = new Set<string>();
  private readonly broker: MockBrokerInstance;
  private listeners: {
    connect: Array<() => void>;
    message: Array<
      (
        topic: string,
        payload: Uint8Array | string,
        packet: { retain?: boolean },
      ) => void
    >;
    error: Array<(err: Error) => void>;
    close: Array<() => void>;
    offline: Array<() => void>;
  } = {
    connect: [],
    message: [],
    error: [],
    close: [],
    offline: [],
  };

  constructor(broker: MockBrokerInstance, options: IClientOptions) {
    this.broker = broker;
    this.options = options;
  }

  on(
    event: 'connect' | 'message' | 'error' | 'close' | 'offline',
    cb: (...args: never[]) => void,
  ): this {
    (this.listeners[event] as Array<(...args: never[]) => void>).push(cb);
    return this;
  }

  emitConnect(): void {
    this.connected = true;
    for (const cb of [...this.listeners.connect]) {
      cb();
    }
  }

  emitMessage(
    topic: string,
    payload: string,
    packet: { retain?: boolean },
  ): void {
    for (const cb of [...this.listeners.message]) {
      cb(topic, new TextEncoder().encode(payload), packet);
    }
  }

  emitError(err: Error): void {
    this.connected = false;
    for (const cb of [...this.listeners.error]) {
      cb(err);
    }
  }

  emitClose(): void {
    this.connected = false;
    for (const cb of [...this.listeners.close]) {
      cb();
    }
  }

  subscribe(
    topicObject: string | string[],
    _opts: { qos: 0 | 1 },
    cb?: (err: Error | null) => void,
  ): this {
    const topics = Array.isArray(topicObject) ? topicObject : [topicObject];
    for (const filter of topics) {
      this.subscriptions.add(filter);
    }
    queueMicrotask(() => {
      cb?.(null);
      for (const filter of topics) {
        this.broker.deliverRetained(this, filter);
      }
    });
    return this;
  }

  publish(
    topic: string,
    message: string,
    opts?: { qos?: 0 | 1; retain?: boolean },
    cb?: (err?: Error) => void,
  ): this {
    this.broker.publish(topic, message, opts);
    cb?.();
    return this;
  }

  end(force?: boolean, cb?: () => void): this {
    const wasConnected = this.connected;
    this.connected = false;
    this.broker.unregister(this);
    if (wasConnected && !force) {
      for (const cbClose of [...this.listeners.close]) {
        cbClose();
      }
    }
    cb?.();
    return this;
  }
}

class MockBrokerInstance {
  readonly clients = new Set<MockMqttClient>();
  readonly retained = new Map<string, string>();
  readonly publishedLog: Array<{
    topic: string;
    message: string;
    retain: boolean;
  }> = [];
  shouldFailConnect = false;
  shouldHangConnect = false;

  register(client: MockMqttClient): void {
    this.clients.add(client);
    if (this.shouldHangConnect) return;
    queueMicrotask(() => {
      if (!this.clients.has(client)) return;
      if (this.shouldFailConnect) {
        this.clients.delete(client);
        client.emitError(new Error('Simulated broker connection failure'));
        return;
      }
      client.emitConnect();
    });
  }

  unregister(client: MockMqttClient): void {
    this.clients.delete(client);
  }

  deliverRetained(client: MockMqttClient, filter: string): void {
    for (const [topic, message] of this.retained.entries()) {
      if (topicMatches(filter, topic) && client.connected) {
        client.emitMessage(topic, message, { retain: true });
      }
    }
  }

  publish(
    topic: string,
    message: string,
    opts?: { qos?: 0 | 1; retain?: boolean },
  ): void {
    const retain = Boolean(opts?.retain);
    this.publishedLog.push({ topic, message, retain });
    if (retain) {
      if (message === '') {
        this.retained.delete(topic);
      } else {
        this.retained.set(topic, message);
      }
    }
    if (message === '') return;

    queueMicrotask(() => {
      for (const client of [...this.clients]) {
        if (!client.connected) continue;
        for (const filter of client.subscriptions) {
          if (topicMatches(filter, topic)) {
            // MQTT 3.1.1 §3.3.1.3: live deliveries to active subscribers have retain=false
            client.emitMessage(topic, message, { retain: false });
            break;
          }
        }
      }
    });
  }

  simulateUncleanDisconnect(client: MockMqttClient): void {
    this.clients.delete(client);
    const will = client.options.will;
    client.emitClose();
    if (will) {
      const payloadStr =
        typeof will.payload === 'string'
          ? will.payload
          : new TextDecoder().decode(will.payload);
      this.publish(will.topic, payloadStr, {
        qos: will.qos === 2 ? 1 : will.qos,
        retain: will.retain,
      });
    }
  }
}

class MockBrokerCluster {
  readonly brokers = new Map<string, MockBrokerInstance>();
  readonly createdClients: MockMqttClient[] = [];

  getBroker(url: string): MockBrokerInstance {
    let broker = this.brokers.get(url);
    if (!broker) {
      broker = new MockBrokerInstance();
      this.brokers.set(url, broker);
    }
    return broker;
  }

  readonly connector: MqttConnector = (url, opts) => {
    const broker = this.getBroker(url);
    const client = new MockMqttClient(broker, opts);
    this.createdClients.push(client);
    broker.register(client);
    return client;
  };
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 1500,
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('MqttRoomManager', () => {
  const managers: MqttRoomManager[] = [];

  afterEach(() => {
    while (managers.length > 0) {
      managers.pop()?.destroy();
    }
  });

  it('automatically falls back from EMQX to HiveMQ when primary broker fails', async () => {
    const cluster = new MockBrokerCluster();
    cluster.getBroker(MQTT_BROKERS[0]).shouldFailConnect = true;

    const host = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
    });
    managers.push(host);

    const statuses: ConnectionStatus[] = [];
    let connectedBroker = '';

    host.startHost('ABCD', 'host-1', {
      onStatusChange: (s) => statuses.push(s),
      onConnected: (_sid, brokerUrl) => {
        connectedBroker = brokerUrl;
      },
      onGuestAction: () => {},
      onGuestPresence: () => {},
    });

    await waitFor(() => connectedBroker !== '');
    expect(connectedBroker).toBe(MQTT_BROKERS[1]);
    expect(statuses).toContain('connecting');
    expect(statuses[statuses.length - 1]).toBe('online');
    expect(host.getActiveBroker()).toBe(MQTT_BROKERS[1]);
  });

  it('falls back to offline mode cleanly when both WSS brokers are unreachable', async () => {
    const cluster = new MockBrokerCluster();
    cluster.getBroker(MQTT_BROKERS[0]).shouldFailConnect = true;
    cluster.getBroker(MQTT_BROKERS[1]).shouldFailConnect = true;

    const host = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
    });
    managers.push(host);

    const statuses: ConnectionStatus[] = [];
    let lastError: string | undefined;

    host.startHost('WXYZ', 'host-1', {
      onStatusChange: (s, err) => {
        statuses.push(s);
        lastError = err;
      },
      onConnected: () => {},
      onGuestAction: () => {},
      onGuestPresence: () => {},
    });

    await waitFor(() => statuses.includes('offline'));
    expect(statuses[statuses.length - 1]).toBe('offline');
    expect(lastError).toContain('Offline');
  });

  it('syncs Host-Authoritative retained public state & per-player private 13-card hands and handles actions', async () => {
    const cluster = new MockBrokerCluster();
    const emqx = cluster.getBroker(MQTT_BROKERS[0]);
    const topics = getRoomTopics('K7M2');

    const engine = new GameEngine('K7M2', 'host-p1', 'Chủ Phòng', 'dragon');
    const host = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 80,
      guestHandshakeTimeoutMs: 120,
      guestJoinResendMs: 60,
    });
    const guest = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 80,
      guestHandshakeTimeoutMs: 120,
      guestJoinResendMs: 60,
    });
    managers.push(host, guest);

    const receivedActions: GuestActionMessage[] = [];
    const publishSnapshot = (forcePlayerId?: string) => {
      const seats = engine.getPublicSeats();
      for (const seat of seats) {
        if (seat.seatIndex === 0 || seat.slotType !== 'HUMAN' || !seat.playerId) {
          continue;
        }
        const snap = engine.getPrivateHandSnapshot(seat.playerId);
        if (snap && (!forcePlayerId || forcePlayerId === seat.playerId)) {
          host.publishPlayerHand(seat.playerId, {
            status: 'ACCEPTED',
            sessionId: host.getSessionId(),
            roomCode: 'K7M2',
            playerId: seat.playerId,
            seatIndex: snap.seatIndex,
            roundNumber: engine.roundNumber,
            stateSeq: 1,
            hand: snap.hand,
            mustIncludeCardId: snap.mustIncludeCardId,
            timestamp: Date.now(),
          });
        }
      }
      host.publishRoomState({
        meta: {
          roomCode: 'K7M2',
          sessionId: host.getSessionId(),
          hostPlayerId: 'host-p1',
          phase: engine.phase,
          rules: engine.rules,
          roundNumber: engine.roundNumber,
          stateSeq: 1,
          updatedAt: Date.now(),
          status: 'ACTIVE',
        },
        seats,
        publicState: {
          currentTurnSeat: engine.currentTurnSeat,
          turnSeq: engine.turnSeq,
          turnDurationMs: engine.turnDurationMs,
          turnRemainingMs: engine.turnDurationMs,
          tableCombo: engine.tableCombo,
          tablePlayHistory: engine.tablePlayHistory,
          playedTwos: engine.playedTwos,
          lastPlayedBy: engine.lastPlayedBy,
          lastBanner: engine.lastBanner,
          roundResults: engine.roundResults,
          chopLog: engine.chopLog,
          lastEmote: null,
          lastTaunt: null,
        },
      });
    };

    let hostOnline = false;
    host.startHost('K7M2', 'host-p1', {
      onStatusChange: (s) => {
        if (s === 'online') hostOnline = true;
      },
      onConnected: () => publishSnapshot(),
      onGuestAction: (action) => {
        receivedActions.push(action);
        if (action.type === 'JOIN') {
          const res = engine.joinHuman(
            action.playerId,
            action.payload.nickname,
            action.payload.avatar,
          );
          if (res.ok) publishSnapshot(action.playerId);
        } else if (action.type === 'TOGGLE_READY') {
          const seat = engine.findHumanSeatByPlayerId(action.playerId);
          if (seat !== null) {
            engine.toggleReady(seat);
            publishSnapshot();
          }
        } else if (action.type === 'LEAVE_ROOM') {
          const seat = engine.findHumanSeatByPlayerId(action.playerId);
          if (seat !== null && engine.phase !== 'PLAYING') {
            engine.kickHumanSeat(seat);
            publishSnapshot();
          }
        }
      },
      onGuestPresence: () => {},
    });

    await waitFor(() => hostOnline);

    let guestStatus: ConnectionStatus = 'idle';
    let guestSnapshot: MqttRoomStatePayload | null = null;
    let guestHand: Extract<MqttPrivateHandPayload, { status: 'ACCEPTED' }> | null =
      null;

    guest.joinRoom('K7M2', 'guest-p2', 'Minh Khôi', 'tiger', {
      onStatusChange: (s) => {
        guestStatus = s;
      },
      onRoomState: (state) => {
        guestSnapshot = state;
      },
      onPrivateHand: (hand) => {
        guestHand = hand;
      },
      onJoinRejected: () => {},
      onHostClosing: () => {},
    });

    await waitFor(
      () => guestStatus === 'online' && guestSnapshot !== null && guestHand !== null,
    );

    // Retained state snapshot exists and never leaks private cards
    const retainedRaw = emqx.retained.get(topics.state);
    expect(retainedRaw).toBeDefined();
    const retainedParsed = JSON.parse(retainedRaw!) as MqttRoomStatePayload;
    expect(retainedParsed.meta.roomCode).toBe('K7M2');
    expect(retainedParsed.seats.some((s) => s.playerId === 'guest-p2')).toBe(true);
    expect((retainedParsed.seats[0] as unknown as Record<string, unknown>).hand).toBeUndefined();

    // Guest readies up and Host starts round -> Guest receives 13 private cards on hand/guest-p2
    guest.sendGuestAction({ type: 'TOGGLE_READY', payload: {} });
    await waitFor(() => receivedActions.some((a) => a.type === 'TOGGLE_READY'));
    expect(engine.seats[1].isReady).toBe(true);

    engine.startRound(Date.now());
    publishSnapshot();

    await waitFor(() => guestHand?.roundNumber === 1 && guestSnapshot?.meta.phase === 'PLAYING');
    expect(guestHand!.hand).toHaveLength(13);

    const recomposed = composeSanitizedRoomState(guestSnapshot!, guestHand!);
    expect(recomposed.mySeat).toBe(1);
    expect(recomposed.myHand).toHaveLength(13);
    expect(recomposed.seats[0].cardCount).toBe(13);
    expect(recomposed.seats[0].revealedHand).toBeUndefined();

    // Verify Guest action envelope shape
    guest.sendGuestAction({ type: 'SEND_EMOTE', payload: { emote: '🔥' } });
    await waitFor(() => receivedActions.some((a) => a.type === 'SEND_EMOTE'));
    const emoteAction = receivedActions.find((a) => a.type === 'SEND_EMOTE')!;
    expect(emoteAction).toMatchObject({
      type: 'SEND_EMOTE',
      playerId: 'guest-p2',
      payload: { emote: '🔥' },
    });
    expect(typeof emoteAction.timestamp).toBe('number');
  });

  it('probes HiveMQ when EMQX is reachable for Guest but Host is only on HiveMQ', async () => {
    const cluster = new MockBrokerCluster();
    // Host fails on EMQX and connects to HiveMQ
    cluster.getBroker(MQTT_BROKERS[0]).shouldFailConnect = true;

    const engine = new GameEngine('HIVE', 'host-p1', 'Host', 'dragon');
    const host = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 50,
    });
    managers.push(host);

    let hostOnline = false;
    host.startHost('HIVE', 'host-p1', {
      onStatusChange: (s) => {
        if (s === 'online') hostOnline = true;
      },
      onConnected: () => {
        host.publishRoomState({
          meta: {
            roomCode: 'HIVE',
            sessionId: host.getSessionId(),
            hostPlayerId: 'host-p1',
            phase: engine.phase,
            rules: engine.rules,
            roundNumber: 0,
            stateSeq: 1,
            updatedAt: Date.now(),
            status: 'ACTIVE',
          },
          seats: engine.getPublicSeats(),
          publicState: {
            currentTurnSeat: null,
            turnSeq: 0,
            turnDurationMs: 20_000,
            turnRemainingMs: 0,
            tableCombo: null,
            tablePlayHistory: [],
            playedTwos: [],
            lastPlayedBy: null,
            lastBanner: null,
            roundResults: null,
            chopLog: [],
            lastEmote: null,
            lastTaunt: null,
          },
        });
      },
      onGuestAction: (action) => {
        if (action.type === 'JOIN') {
          const res = engine.joinHuman(
            action.playerId,
            action.payload.nickname,
            action.payload.avatar,
          );
          if (res.ok && res.seatIndex !== undefined) {
            host.publishPlayerHand(action.playerId, {
              status: 'ACCEPTED',
              sessionId: host.getSessionId(),
              roomCode: 'HIVE',
              playerId: action.playerId,
              seatIndex: res.seatIndex,
              roundNumber: 0,
              stateSeq: 2,
              hand: [],
              mustIncludeCardId: null,
              timestamp: Date.now(),
            });
          }
        }
      },
      onGuestPresence: () => {},
    });

    await waitFor(() => hostOnline);
    expect(host.getActiveBroker()).toBe(MQTT_BROKERS[1]);

    // Now EMQX is reachable for Guest, but Host is on HiveMQ
    cluster.getBroker(MQTT_BROKERS[0]).shouldFailConnect = false;

    const guest = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
      guestHandshakeTimeoutMs: 90,
      guestJoinResendMs: 40,
    });
    managers.push(guest);

    let guestOnline = false;
    guest.joinRoom('HIVE', 'guest-p2', 'Khách', 'phoenix', {
      onStatusChange: (s) => {
        if (s === 'online') guestOnline = true;
      },
      onRoomState: () => {},
      onPrivateHand: () => {},
      onJoinRejected: () => {},
      onHostClosing: () => {},
    });

    await waitFor(() => guestOnline);
    expect(guest.getActiveBroker()).toBe(MQTT_BROKERS[1]);
  });

  it('detects immediate disconnect via MQTT LWT on presence topic and ignores stale retained snapshots', async () => {
    const cluster = new MockBrokerCluster();
    const emqx = cluster.getBroker(MQTT_BROKERS[0]);
    const topics = getRoomTopics('LWT1');

    // Seed stale retained state & hand on broker before Guest tries to join non-existent room
    emqx.retained.set(
      topics.state,
      JSON.stringify({
        meta: {
          roomCode: 'LWT1',
          sessionId: 'stale-session',
          hostPlayerId: 'old-host',
          phase: 'LOBBY',
          rules: { region: 'TLMN', tlmtSubRule: 'SAME_SUIT' },
          roundNumber: 0,
          stateSeq: 1,
          updatedAt: 1,
          status: 'ACTIVE',
        },
        seats: [],
        publicState: {
          currentTurnSeat: null,
          turnSeq: 0,
          turnDurationMs: 20_000,
          turnRemainingMs: 0,
          tableCombo: null,
          tablePlayHistory: [],
          playedTwos: [],
          lastPlayedBy: null,
          lastBanner: null,
          roundResults: null,
          chopLog: [],
          lastEmote: null,
          lastTaunt: null,
        },
      }),
    );
    emqx.retained.set(
      topics.hand('guest-stale'),
      JSON.stringify({
        status: 'ACCEPTED',
        sessionId: 'stale-session',
        roomCode: 'LWT1',
        playerId: 'guest-stale',
        seatIndex: 1,
        roundNumber: 0,
        stateSeq: 1,
        hand: [],
        mustIncludeCardId: null,
        timestamp: 1,
      }),
    );

    const ghostProbeGuest = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 40,
      guestHandshakeTimeoutMs: 70,
      guestJoinResendMs: 30,
    });
    managers.push(ghostProbeGuest);

    let ghostStatus: ConnectionStatus = 'idle';
    let ghostGotState = false;
    ghostProbeGuest.joinRoom('LWT1', 'guest-stale', 'Ghost', 'tiger', {
      onStatusChange: (s) => {
        ghostStatus = s;
      },
      onRoomState: () => {
        ghostGotState = true;
      },
      onPrivateHand: () => {},
      onJoinRejected: () => {},
      onHostClosing: () => {},
    });

    await waitFor(() => ghostStatus === 'error');
    expect(ghostGotState).toBe(false);

    // Clear stale retained entries and test real Host + Guest LWT
    emqx.retained.clear();
    const host = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
    });
    const guest = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
      guestHandshakeTimeoutMs: 120,
      guestJoinResendMs: 50,
      hostOfflineGraceMs: 80,
    });
    managers.push(host, guest);

    const presenceEvents: Array<{ playerId: string; online: boolean }> = [];
    let hostOnline = false;

    host.startHost('LIVE', 'host-1', {
      onStatusChange: (s) => {
        if (s === 'online') hostOnline = true;
      },
      onConnected: () => {},
      onGuestAction: (action) => {
        if (action.type === 'JOIN') {
          host.publishPlayerHand(action.playerId, {
            status: 'ACCEPTED',
            sessionId: host.getSessionId(),
            roomCode: 'LIVE',
            playerId: action.playerId,
            seatIndex: 1,
            roundNumber: 0,
            stateSeq: 1,
            hand: [],
            mustIncludeCardId: null,
            timestamp: Date.now(),
          });
        }
      },
      onGuestPresence: (playerId, online) => {
        presenceEvents.push({ playerId, online });
      },
    });
    await waitFor(() => hostOnline);

    let guestOnline = false;
    let hostClosedReason = '';
    guest.joinRoom('LIVE', 'guest-lwt', 'Lan', 'phoenix', {
      onStatusChange: (s) => {
        if (s === 'online') guestOnline = true;
      },
      onRoomState: () => {},
      onPrivateHand: () => {},
      onJoinRejected: () => {},
      onHostClosing: (reason) => {
        hostClosedReason = reason;
      },
    });

    await waitFor(() => guestOnline);
    await waitFor(() =>
      presenceEvents.some((e) => e.playerId === 'guest-lwt' && e.online),
    );

    // Simulate guest browser tab closed abruptly -> broker triggers Guest LWT
    const guestClient = cluster.createdClients.find((c) =>
      c.options.clientId?.startsWith('tl_g_LIVE_'),
    )!;
    emqx.simulateUncleanDisconnect(guestClient);

    await waitFor(() =>
      presenceEvents.some((e) => e.playerId === 'guest-lwt' && !e.online),
    );

    // Connect second guest and verify Host unclean disconnect notifies Guest via LWT grace timeout
    const guest2 = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
      guestHandshakeTimeoutMs: 120,
      guestJoinResendMs: 50,
      hostOfflineGraceMs: 60,
    });
    managers.push(guest2);

    let guest2Online = false;
    let guest2Closed = '';
    guest2.joinRoom('LIVE', 'guest-2', 'Hùng', 'carp', {
      onStatusChange: (s) => {
        if (s === 'online') guest2Online = true;
      },
      onRoomState: () => {},
      onPrivateHand: () => {},
      onJoinRejected: () => {},
      onHostClosing: (reason) => {
        guest2Closed = reason;
      },
    });

    await waitFor(() => guest2Online);
    const hostClient = cluster.createdClients.find((c) =>
      c.options.clientId?.startsWith('tl_h_LIVE_'),
    )!;
    emqx.simulateUncleanDisconnect(hostClient);

    await waitFor(() => guest2Closed !== '');
    expect(guest2Closed).toContain('Chủ phòng');
    expect(hostClosedReason).toBe('');
  });

  it('deduplicates QoS 1 redelivered guest actions on Host', async () => {
    const cluster = new MockBrokerCluster();
    const emqx = cluster.getBroker(MQTT_BROKERS[0]);
    const topics = getRoomTopics('DEDP');

    const host = new MqttRoomManager({
      connector: cluster.connector,
      brokerConnectTimeoutMs: 60,
    });
    managers.push(host);

    const actions: GuestActionMessage[] = [];
    let hostOnline = false;
    host.startHost('DEDP', 'host-1', {
      onStatusChange: (s) => {
        if (s === 'online') hostOnline = true;
      },
      onConnected: () => {},
      onGuestAction: (a) => actions.push(a),
      onGuestPresence: () => {},
    });

    await waitFor(() => hostOnline);

    const duplicatePayload = JSON.stringify({
      type: 'PLAY_CARDS',
      playerId: 'guest-dup',
      payload: { cardIds: ['3-0'] },
      timestamp: 123456789,
    });

    emqx.publish(topics.action, duplicatePayload, { qos: 1, retain: false });
    emqx.publish(topics.action, duplicatePayload, { qos: 1, retain: false });

    await waitFor(() => actions.length === 1);
    await new Promise((r) => setTimeout(r, 30));
    expect(actions).toHaveLength(1);
  });
});
