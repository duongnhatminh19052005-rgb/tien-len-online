import type {
  Card,
  ChopRecord,
  EmoteId,
  EvaluatedCombo,
  GameBanner,
  GameRules,
  RoomPhase,
  RoundSeatResult,
  SanitizedRoomState,
  SanitizedSeat,
  SeatIndex,
  TablePlayEntry,
} from '../engine/types';

export const MQTT_TOPIC_PREFIX = 'tien-len-v1';

export const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
] as const;

export interface RoomTopics {
  state: string;
  action: string;
  hand: (playerId: string) => string;
  presence: (playerId: string) => string;
  presenceWildcard: string;
}

export function getRoomTopics(roomCode: string): RoomTopics {
  const base = `${MQTT_TOPIC_PREFIX}/${roomCode}`;
  return {
    state: `${base}/state`,
    action: `${base}/action`,
    hand: (playerId: string) => `${base}/hand/${playerId}`,
    presence: (playerId: string) => `${base}/presence/${playerId}`,
    presenceWildcard: `${base}/presence/+`,
  };
}

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'online'
  | 'reconnecting'
  | 'offline'
  | 'error';

export interface PublicSeatState extends SanitizedSeat {
  playerId: string | null;
}

export interface RoomMeta {
  roomCode: string;
  sessionId: string;
  hostPlayerId: string;
  phase: RoomPhase;
  rules: GameRules;
  roundNumber: number;
  stateSeq: number;
  updatedAt: number;
  status: 'ACTIVE' | 'CLOSED';
  closedReason?: string;
}

export interface RoomEmoteSnapshot {
  id: string;
  seatIndex: SeatIndex;
  emote: EmoteId;
  timestamp: number;
}

export interface RoomTauntSnapshot {
  id: string;
  seatIndex: SeatIndex;
  text: string;
  timestamp: number;
}

export interface PublicTableState {
  currentTurnSeat: SeatIndex | null;
  turnSeq: number;
  turnDurationMs: number;
  turnRemainingMs: number;
  tableCombo: EvaluatedCombo | null;
  tablePlayHistory: TablePlayEntry[];
  playedTwos: Card[];
  lastPlayedBy: SeatIndex | null;
  lastBanner: GameBanner | null;
  roundResults: RoundSeatResult[] | null;
  chopLog: ChopRecord[];
  lastEmote: RoomEmoteSnapshot | null;
  lastTaunt: RoomTauntSnapshot | null;
}

export interface MqttRoomStatePayload {
  meta: RoomMeta;
  seats: PublicSeatState[];
  publicState: PublicTableState;
}

export type MqttPrivateHandPayload =
  | {
      status: 'ACCEPTED';
      sessionId: string;
      roomCode: string;
      playerId: string;
      seatIndex: SeatIndex;
      roundNumber: number;
      stateSeq: number;
      hand: Card[];
      mustIncludeCardId: string | null;
      errorNotice?: string;
      timestamp: number;
    }
  | {
      status: 'REJECTED';
      sessionId: string;
      roomCode: string;
      playerId: string;
      reason: string;
      timestamp: number;
    };

export type GuestActionMessage =
  | {
      type: 'JOIN';
      playerId: string;
      payload: { nickname: string; avatar: string };
      timestamp: number;
    }
  | {
      type: 'PLAY_CARDS';
      playerId: string;
      payload: { cardIds: string[] };
      timestamp: number;
    }
  | {
      type: 'PASS_TURN';
      playerId: string;
      payload: Record<string, never>;
      timestamp: number;
    }
  | {
      type: 'SEND_EMOTE';
      playerId: string;
      payload: { emote: EmoteId };
      timestamp: number;
    }
  | {
      type: 'SEND_TAUNT';
      playerId: string;
      payload: { text: string };
      timestamp: number;
    }
  | {
      type: 'TOGGLE_READY';
      playerId: string;
      payload: Record<string, never>;
      timestamp: number;
    }
  | {
      type: 'LEAVE_ROOM';
      playerId: string;
      payload: Record<string, never>;
      timestamp: number;
    };

export type GuestActionType = GuestActionMessage['type'];

export type GuestActionInput =
  | { type: 'JOIN'; payload: { nickname: string; avatar: string } }
  | { type: 'PLAY_CARDS'; payload: { cardIds: string[] } }
  | { type: 'PASS_TURN'; payload: Record<string, never> }
  | { type: 'SEND_EMOTE'; payload: { emote: EmoteId } }
  | { type: 'SEND_TAUNT'; payload: { text: string } }
  | { type: 'TOGGLE_READY'; payload: Record<string, never> }
  | { type: 'LEAVE_ROOM'; payload: Record<string, never> };

export interface MqttPresencePayload {
  playerId: string;
  role: 'host' | 'guest';
  online: boolean;
  sessionId?: string;
  closed?: boolean;
  reason?: string;
  timestamp?: number;
}

export function composeSanitizedRoomState(
  snapshot: MqttRoomStatePayload,
  privateHand: Extract<MqttPrivateHandPayload, { status: 'ACCEPTED' }>,
): SanitizedRoomState {
  const sameRound = privateHand.roundNumber === snapshot.meta.roundNumber;
  const sanitizedSeats: SanitizedSeat[] = snapshot.seats.map((seat) => ({
    seatIndex: seat.seatIndex,
    slotType: seat.slotType,
    nickname: seat.nickname,
    avatar: seat.avatar,
    isHost: seat.isHost,
    isReady: seat.isReady,
    isOnline: seat.isOnline,
    cardCount: seat.cardCount,
    hasPassed: seat.hasPassed,
    finishRank: seat.finishRank,
    isConged: seat.isConged,
    score: seat.score,
    lastAction: seat.lastAction,
    revealedHand: seat.revealedHand ? [...seat.revealedHand] : undefined,
  }));

  return {
    roomCode: snapshot.meta.roomCode,
    phase: snapshot.meta.phase,
    rules: { ...snapshot.meta.rules },
    roundNumber: snapshot.meta.roundNumber,
    mySeat: privateHand.seatIndex,
    myHand: sameRound ? [...privateHand.hand] : [],
    seats: sanitizedSeats,
    currentTurnSeat: snapshot.publicState.currentTurnSeat,
    turnSeq: snapshot.publicState.turnSeq,
    turnDurationMs: snapshot.publicState.turnDurationMs,
    turnRemainingMs: snapshot.publicState.turnRemainingMs,
    tableCombo: snapshot.publicState.tableCombo
      ? { ...snapshot.publicState.tableCombo }
      : null,
    tablePlayHistory: [...snapshot.publicState.tablePlayHistory],
    playedTwos: [...snapshot.publicState.playedTwos],
    lastPlayedBy: snapshot.publicState.lastPlayedBy,
    mustIncludeCardId:
      sameRound &&
      snapshot.publicState.currentTurnSeat === privateHand.seatIndex
        ? privateHand.mustIncludeCardId
        : null,
    lastBanner: snapshot.publicState.lastBanner,
    roundResults: snapshot.publicState.roundResults,
    chopLog: [...snapshot.publicState.chopLog],
  };
}
