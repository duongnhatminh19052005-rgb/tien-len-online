export type Rank = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;
// 11 = J, 12 = Q, 13 = K, 14 = A, 15 = 2

export type Suit = 0 | 1 | 2 | 3;
// 0 = ♠ (Bích), 1 = ♣ (Chuồn/Tép), 2 = ♦ (Rô), 3 = ♥ (Cơ)

export interface Card {
  id: string;
  rank: Rank;
  suit: Suit;
}

export type ComboType =
  | 'SINGLE'
  | 'PAIR'
  | 'TRIPLE'
  | 'STRAIGHT'
  | 'THREE_CONSECUTIVE_PAIRS'
  | 'FOUR_CONSECUTIVE_PAIRS'
  | 'FOUR_OF_A_KIND';

export interface EvaluatedCombo {
  type: ComboType;
  cards: Card[];
  highCard: Card;
  length: number;
  rank: Rank;
}

export type RegionRule = 'TLMN' | 'TLMT';

export type TlmtSubRule = 'SAME_SUIT' | 'SAME_COLOR';

export interface GameRules {
  region: RegionRule;
  tlmtSubRule: TlmtSubRule;
}

export type SeatIndex = 0 | 1 | 2 | 3;

export type SeatSlotType = 'HUMAN' | 'BOT' | 'OPEN';

export type EmoteId = '😂' | '🔥' | '😱' | '👏' | '🐷';

export type ToiTrangType =
  | 'DRAGON_STRAIGHT'
  | 'FOUR_TWOS'
  | 'FIVE_CONSECUTIVE_PAIRS'
  | 'SIX_PAIRS'
  | 'FOUR_TRIPLES';

export type BannerKind =
  | 'FOUR_OF_A_KIND'
  | 'THREE_CONSECUTIVE_PAIRS'
  | 'FOUR_CONSECUTIVE_PAIRS'
  | 'CHOP'
  | 'DOUBLE_CHOP'
  | 'TOI_TRANG'
  | 'CONG';

export interface GameBanner {
  id: string;
  kind: BannerKind;
  title: string;
  subtitle: string;
  actorSeat: SeatIndex;
}

export interface ChopRecord {
  chopperSeat: SeatIndex;
  victimSeat: SeatIndex;
  points: number;
  label: string;
}

export interface ThoiPenaltyItem {
  label: string;
  points: number;
  cards: Card[];
}

export interface RoundSeatResult {
  seatIndex: SeatIndex;
  nickname: string;
  avatar: string;
  placement: number;
  placementLabel: string;
  roundDelta: number;
  totalScore: number;
  isToiTrang: boolean;
  toiTrangLabel?: string;
  isConged: boolean;
  thoiPenalties: ThoiPenaltyItem[];
  chopDelta: number;
  remainingCards: Card[];
}

export interface TablePlayEntry {
  id: string;
  seatIndex: SeatIndex;
  combo: EvaluatedCombo;
  isChop: boolean;
  victimSeat?: SeatIndex;
  isNewTrick?: boolean;
}

export interface SanitizedSeat {
  seatIndex: SeatIndex;
  slotType: SeatSlotType;
  nickname: string;
  avatar: string;
  isHost: boolean;
  isReady: boolean;
  isOnline: boolean;
  cardCount: number;
  hasPassed: boolean;
  finishRank: number | null;
  isConged: boolean;
  score: number;
  lastAction: string | null;
  revealedHand?: Card[];
}

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'ROUND_END';

export interface SanitizedRoomState {
  roomCode: string;
  phase: RoomPhase;
  rules: GameRules;
  roundNumber: number;
  mySeat: SeatIndex;
  myHand: Card[];
  seats: SanitizedSeat[];
  currentTurnSeat: SeatIndex | null;
  turnSeq: number;
  turnDurationMs: number;
  turnRemainingMs: number;
  tableCombo: EvaluatedCombo | null;
  tablePlayHistory: TablePlayEntry[];
  playedTwos: Card[];
  lastPlayedBy: SeatIndex | null;
  mustIncludeCardId: string | null;
  lastBanner: GameBanner | null;
  roundResults: RoundSeatResult[] | null;
  chopLog: ChopRecord[];
}
