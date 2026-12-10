import type { EmoteId, GameBanner, SanitizedRoomState, SeatIndex } from '../engine/types';

export const ROOM_PEER_PREFIX = 'tl-game-room-';

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'online'
  | 'reconnecting'
  | 'offline'
  | 'error';

export type ClientIntent =
  | { type: 'JOIN_ROOM'; playerId: string; nickname: string; avatar: string }
  | { type: 'PLAY_CARDS'; cardIds: string[] }
  | { type: 'PASS_TURN' }
  | { type: 'SEND_EMOTE'; emote: EmoteId }
  | { type: 'SEND_TAUNT'; text: string }
  | { type: 'TOGGLE_READY' }
  | { type: 'PING'; ts: number };

export type HostMessage =
  | { type: 'JOIN_ACCEPTED'; seatIndex: SeatIndex; state: SanitizedRoomState }
  | { type: 'JOIN_REJECTED'; reason: string }
  | { type: 'STATE_SYNC'; state: SanitizedRoomState }
  | { type: 'EMOTE_EVENT'; seatIndex: SeatIndex; emote: EmoteId; id: string }
  | { type: 'TAUNT_EVENT'; seatIndex: SeatIndex; text: string; id: string }
  | { type: 'BANNER_EVENT'; banner: GameBanner }
  | { type: 'PONG'; ts: number }
  | { type: 'HOST_CLOSING'; reason: string };
