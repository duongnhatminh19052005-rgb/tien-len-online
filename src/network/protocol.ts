import type {
  EmoteId,
  GameBanner,
  GameRules,
  SanitizedRoomState,
  SeatIndex,
} from '../engine/types';

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'online'
  | 'reconnecting'
  | 'offline'
  | 'error';

export type ClientIntent =
  | {
      type: 'CREATE_ROOM';
      playerId: string;
      nickname: string;
      avatar: string;
      initialRules?: GameRules;
    }
  | { type: 'JOIN_ROOM'; playerId: string; nickname: string; avatar: string }
  | { type: 'SET_RULES'; rules: GameRules }
  | { type: 'TOGGLE_SEAT_SLOT'; seatIndex: SeatIndex }
  | { type: 'START_ROUND' }
  | { type: 'RETURN_TO_LOBBY' }
  | { type: 'PLAY_CARDS'; cardIds: string[] }
  | { type: 'SELECT_CARDS'; cardIds?: string[] }
  | { type: 'PASS_TURN' }
  | { type: 'SEND_EMOTE'; emote: EmoteId }
  | { type: 'SEND_TAUNT'; text: string }
  | { type: 'TOGGLE_READY' }
  | { type: 'LEAVE_ROOM' }
  | { type: 'PING'; ts: number };

export type ServerMessage =
  | { type: 'JOIN_ACCEPTED'; seatIndex: SeatIndex; state: SanitizedRoomState }
  | { type: 'JOIN_REJECTED'; reason: string }
  | { type: 'ROOM_TAKEN'; reason: string }
  | { type: 'ACTION_ERROR'; error: string }
  | { type: 'STATE_SYNC'; state: SanitizedRoomState }
  | { type: 'EMOTE_EVENT'; seatIndex: SeatIndex; emote: EmoteId; id: string }
  | { type: 'TAUNT_EVENT'; seatIndex: SeatIndex; text: string; id: string }
  | { type: 'BANNER_EVENT'; banner: GameBanner }
  | { type: 'PONG'; ts: number }
  | { type: 'HOST_CLOSING'; reason: string };

export type HostMessage = ServerMessage;
