import {
  canBeat,
  evaluateCombo,
  getComboDisplayName,
  getValidBeatingMoves,
  isChopMove,
} from './combinations';
import { cardPower, createDeck, isRedSuit, shuffleDeck, sortCards } from './deck';
import { detectToiTrang, evaluateThoiPenalties } from './specialHands';
import type {
  BannerKind,
  Card,
  ChopRecord,
  EvaluatedCombo,
  GameBanner,
  GameRules,
  RoomPhase,
  RoundSeatResult,
  SanitizedRoomState,
  SanitizedSeat,
  SeatIndex,
  SeatSlotType,
  TablePlayEntry,
} from './types';
import type { PublicSeatState } from '../network/protocol';

interface InternalSeat {
  seatIndex: SeatIndex;
  slotType: SeatSlotType;
  playerId: string | null;
  nickname: string;
  avatar: string;
  isHost: boolean;
  isReady: boolean;
  isOnline: boolean;
  hand: Card[];
  hasPassed: boolean;
  finishRank: number | null;
  isConged: boolean;
  score: number;
  cardsPlayedCount: number;
  lastAction: string | null;
}

export interface PlayResult {
  ok: boolean;
  error?: string;
  banner?: GameBanner;
  isChop?: boolean;
  roundEnded?: boolean;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export interface JoinResult {
  ok: boolean;
  seatIndex?: SeatIndex;
  error?: string;
}

const DEFAULT_BOTS: Array<{ nickname: string; avatar: string }> = [
  { nickname: 'Host', avatar: 'dragon' },
  { nickname: 'Bot Minh', avatar: 'tiger' },
  { nickname: 'Bot Lan', avatar: 'phoenix' },
  { nickname: 'Bot Hùng', avatar: 'carp' },
];

const PLACEMENT_LABELS = ['Nhất', 'Nhì', 'Ba', 'Bét'];

export const TURN_DURATION_MS = 20_000;

export class GameEngine {
  roomCode: string;
  phase: RoomPhase = 'LOBBY';
  rules: GameRules = { region: 'TLMN', tlmtSubRule: 'SAME_SUIT' };
  roundNumber = 0;
  seats: InternalSeat[];
  currentTurnSeat: SeatIndex | null = null;
  turnSeq = 0;
  turnDurationMs = TURN_DURATION_MS;
  turnStartTimeMs = 0;
  tableCombo: EvaluatedCombo | null = null;
  tablePlayHistory: TablePlayEntry[] = [];
  playedTwos: Card[] = [];
  lastPlayedBy: SeatIndex | null = null;
  mustIncludeCardId: string | null = null;
  lastBanner: GameBanner | null = null;
  roundResults: RoundSeatResult[] | null = null;
  chopLog: ChopRecord[] = [];

  private nextFinishRank = 1;
  private lastWinnerSeat: SeatIndex | null = null;
  private pendingChopPoints = 0;
  private roundChopDeltas: Record<SeatIndex, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  private eventSeq = 0;

  constructor(
    roomCode: string,
    hostPlayerId: string,
    hostNickname: string,
    hostAvatar: string,
  ) {
    this.roomCode = roomCode;
    this.seats = ([0, 1, 2, 3] as SeatIndex[]).map((seatIndex) => {
      if (seatIndex === 0) {
        return {
          seatIndex,
          slotType: 'HUMAN',
          playerId: hostPlayerId,
          nickname: hostNickname || 'Chủ Phòng',
          avatar: hostAvatar || 'dragon',
          isHost: true,
          isReady: true,
          isOnline: true,
          hand: [],
          hasPassed: false,
          finishRank: null,
          isConged: false,
          score: 0,
          cardsPlayedCount: 0,
          lastAction: null,
        };
      }
      const bot = DEFAULT_BOTS[seatIndex];
      return {
        seatIndex,
        slotType: 'BOT',
        playerId: `bot-${seatIndex}`,
        nickname: bot.nickname,
        avatar: bot.avatar,
        isHost: false,
        isReady: true,
        isOnline: true,
        hand: [],
        hasPassed: false,
        finishRank: null,
        isConged: false,
        score: 0,
        cardsPlayedCount: 0,
        lastAction: null,
      };
    });
  }

  private nextId(prefix: string): string {
    this.eventSeq += 1;
    return `${prefix}-${this.roundNumber}-${this.eventSeq}`;
  }

  setRules(rules: GameRules): ActionResult {
    if (this.phase === 'PLAYING') {
      return { ok: false, error: 'Không thể đổi luật khi đang trong ván đấu.' };
    }
    this.rules = { ...rules };
    return { ok: true };
  }

  toggleSeatSlot(seatIndex: SeatIndex): ActionResult {
    if (seatIndex === 0) {
      return { ok: false, error: 'Không thể đổi ghế của Chủ phòng.' };
    }
    if (this.phase === 'PLAYING') {
      return { ok: false, error: 'Không thể đổi ghế khi ván đấu đang diễn ra.' };
    }
    const seat = this.seats[seatIndex];
    if (seat.slotType === 'HUMAN') {
      return { ok: false, error: 'Ghế này đang có người chơi ngồi.' };
    }
    if (seat.slotType === 'BOT') {
      seat.slotType = 'OPEN';
      seat.playerId = null;
      seat.nickname = 'Chỗ trống';
      seat.avatar = 'knight';
      seat.isReady = false;
      seat.isOnline = false;
    } else {
      const bot = DEFAULT_BOTS[seatIndex];
      seat.slotType = 'BOT';
      seat.playerId = `bot-${seatIndex}`;
      seat.nickname = bot.nickname;
      seat.avatar = bot.avatar;
      seat.isReady = true;
      seat.isOnline = true;
    }
    return { ok: true };
  }

  kickHumanSeat(seatIndex: SeatIndex): ActionResult {
    if (seatIndex === 0) {
      return { ok: false, error: 'Không thể rời ghế Chủ phòng.' };
    }
    if (this.phase === 'PLAYING') {
      return { ok: false, error: 'Không thể mời ra khi ván đang diễn ra.' };
    }
    const seat = this.seats[seatIndex];
    const bot = DEFAULT_BOTS[seatIndex];
    seat.slotType = 'BOT';
    seat.playerId = `bot-${seatIndex}`;
    seat.nickname = bot.nickname;
    seat.avatar = bot.avatar;
    seat.isReady = true;
    seat.isOnline = true;
    seat.hand = [];
    return { ok: true };
  }

  joinHuman(playerId: string, nickname: string, avatar: string): JoinResult {
    const cleanName = nickname.trim().slice(0, 18) || 'Người chơi';
    const cleanAvatar = avatar || 'knight';

    // Reconnect to existing seat if playerId matches (works in any phase)
    const existing = this.seats.find(
      (s) => s.slotType === 'HUMAN' && s.playerId === playerId,
    );
    if (existing) {
      existing.nickname = cleanName;
      existing.avatar = cleanAvatar;
      existing.isOnline = true;
      return { ok: true, seatIndex: existing.seatIndex };
    }

    if (this.phase === 'PLAYING') {
      return {
        ok: false,
        error: 'Ván đấu đang diễn ra, vui lòng đợi ván kết thúc!',
      };
    }

    // Prefer OPEN seat first, else take over a BOT seat
    const openSeat = this.seats.find((s) => s.slotType === 'OPEN');
    const botSeat = this.seats.find((s) => s.slotType === 'BOT');
    const target = openSeat ?? botSeat;
    if (!target) {
      return { ok: false, error: 'Phòng đã đủ 4 người chơi!' };
    }

    target.slotType = 'HUMAN';
    target.playerId = playerId;
    target.nickname = cleanName;
    target.avatar = cleanAvatar;
    target.isReady = this.phase === 'ROUND_END';
    target.isOnline = true;
    target.hand = [];
    target.hasPassed = false;
    target.finishRank = null;
    target.isConged = false;
    target.lastAction = null;

    return { ok: true, seatIndex: target.seatIndex };
  }

  setPlayerOnline(seatIndex: SeatIndex, online: boolean): void {
    const seat = this.seats[seatIndex];
    if (seat.slotType === 'HUMAN') {
      seat.isOnline = online;
    }
  }

  toggleReady(seatIndex: SeatIndex): ActionResult {
    if (this.phase !== 'LOBBY') {
      return { ok: false, error: 'Chỉ có thể sẵn sàng ở phòng chờ.' };
    }
    const seat = this.seats[seatIndex];
    if (seat.slotType !== 'HUMAN') {
      return { ok: false, error: 'Ghế không hợp lệ.' };
    }
    if (seat.isHost) {
      seat.isReady = true;
      return { ok: true };
    }
    seat.isReady = !seat.isReady;
    return { ok: true };
  }

  canStartRound(): { ok: boolean; reason?: string } {
    const active = this.seats.filter((s) => s.slotType !== 'OPEN');
    if (active.length < 2) {
      return { ok: false, reason: 'Cần ít nhất 2 người chơi hoặc Bot để bắt đầu.' };
    }
    if (this.phase === 'LOBBY') {
      const unreadyHuman = active.find(
        (s) => s.slotType === 'HUMAN' && !s.isHost && !s.isReady,
      );
      if (unreadyHuman) {
        return {
          ok: false,
          reason: `Đang đợi ${unreadyHuman.nickname} nhấn Sẵn sàng.`,
        };
      }
    }
    return { ok: true };
  }

  startRound(nowMs: number = Date.now()): ActionResult {
    const check = this.canStartRound();
    if (!check.ok) {
      return { ok: false, error: check.reason };
    }

    const activeSeats = this.seats.filter((s) => s.slotType !== 'OPEN');
    this.roundNumber += 1;
    this.nextFinishRank = 1;
    this.tableCombo = null;
    this.tablePlayHistory = [];
    this.playedTwos = [];
    this.lastPlayedBy = null;
    this.mustIncludeCardId = null;
    this.lastBanner = null;
    this.roundResults = null;
    this.chopLog = [];
    this.pendingChopPoints = 0;
    this.roundChopDeltas = { 0: 0, 1: 0, 2: 0, 3: 0 };

    const deck = shuffleDeck(createDeck());
    for (const seat of this.seats) {
      seat.hand = [];
      seat.hasPassed = false;
      seat.finishRank = null;
      seat.isConged = false;
      seat.cardsPlayedCount = 0;
      seat.lastAction = null;
    }

    activeSeats.forEach((seat, idx) => {
      seat.hand = sortCards(deck.slice(idx * 13, (idx + 1) * 13), 'rank');
    });

    // Determine starting seat
    let startingSeat: SeatIndex = activeSeats[0].seatIndex;
    if (
      this.roundNumber === 1 ||
      this.lastWinnerSeat === null ||
      this.seats[this.lastWinnerSeat].slotType === 'OPEN'
    ) {
      // Find 3♠ or lowest dealt card
      let lowestSeat = activeSeats[0];
      let lowestCard = lowestSeat.hand[0];
      for (const seat of activeSeats) {
        for (const card of seat.hand) {
          if (cardPower(card) < cardPower(lowestCard)) {
            lowestCard = card;
            lowestSeat = seat;
          }
        }
      }
      startingSeat = lowestSeat.seatIndex;
      this.mustIncludeCardId = lowestCard.id;
    } else {
      startingSeat = this.lastWinnerSeat;
      this.mustIncludeCardId = null;
    }

    // Check Tới Trắng in turn order starting from startingSeat
    for (let offset = 0; offset < 4; offset++) {
      const idx = ((startingSeat + offset) % 4) as SeatIndex;
      const seat = this.seats[idx];
      if (seat.slotType === 'OPEN') continue;
      const toiTrang = detectToiTrang(seat.hand, this.rules);
      if (toiTrang) {
        this.resolveToiTrang(seat.seatIndex, toiTrang.label);
        return { ok: true };
      }
    }

    this.phase = 'PLAYING';
    this.currentTurnSeat = startingSeat;
    this.turnSeq += 1;
    this.turnStartTimeMs = nowMs;
    return { ok: true };
  }

  private resolveToiTrang(winnerSeat: SeatIndex, toiTrangLabel: string): void {
    const activeSeats = this.seats.filter((s) => s.slotType !== 'OPEN');
    const winner = this.seats[winnerSeat];
    winner.finishRank = 1;
    this.lastWinnerSeat = winnerSeat;

    const perOpponent = 12;
    const loserCount = activeSeats.length - 1;

    let rankCounter = 2;
    const results: RoundSeatResult[] = [];

    for (const seat of activeSeats) {
      if (seat.seatIndex === winnerSeat) {
        const delta = perOpponent * loserCount;
        seat.score += delta;
        results.push({
          seatIndex: seat.seatIndex,
          nickname: seat.nickname,
          avatar: seat.avatar,
          placement: 1,
          placementLabel: 'Nhất',
          roundDelta: delta,
          totalScore: seat.score,
          isToiTrang: true,
          toiTrangLabel,
          isConged: false,
          thoiPenalties: [],
          chopDelta: 0,
          remainingCards: [...seat.hand],
        });
      }
    }

    for (let offset = 1; offset < 4; offset++) {
      const idx = ((winnerSeat + offset) % 4) as SeatIndex;
      const seat = this.seats[idx];
      if (seat.slotType === 'OPEN') continue;
      const placement = rankCounter++;
      seat.finishRank = placement;
      const delta = -perOpponent;
      seat.score += delta;
      results.push({
        seatIndex: seat.seatIndex,
        nickname: seat.nickname,
        avatar: seat.avatar,
        placement,
        placementLabel: PLACEMENT_LABELS[placement - 1] ?? `Hạng ${placement}`,
        roundDelta: delta,
        totalScore: seat.score,
        isToiTrang: false,
        isConged: false,
        thoiPenalties: [],
        chopDelta: 0,
        remainingCards: [...seat.hand],
      });
    }

    this.roundResults = results.sort((a, b) => a.placement - b.placement);
    this.lastBanner = {
      id: this.nextId('banner'),
      kind: 'TOI_TRANG',
      title: 'TỚI TRẮNG!',
      subtitle: `${winner.nickname} thắng ngay với ${toiTrangLabel}`,
      actorSeat: winnerSeat,
    };
    this.currentTurnSeat = null;
    this.phase = 'ROUND_END';
  }

  private isInRound(seat: InternalSeat): boolean {
    return (
      seat.slotType !== 'OPEN' && seat.finishRank === null && !seat.isConged
    );
  }

  private nextInRoundSeat(afterSeat: SeatIndex): SeatIndex | null {
    for (let offset = 1; offset <= 4; offset++) {
      const idx = ((afterSeat + offset) % 4) as SeatIndex;
      if (this.isInRound(this.seats[idx])) return idx;
    }
    return null;
  }

  private nextUnpassedInRoundSeat(afterSeat: SeatIndex): SeatIndex | null {
    for (let offset = 1; offset <= 4; offset++) {
      const idx = ((afterSeat + offset) % 4) as SeatIndex;
      const s = this.seats[idx];
      if (this.isInRound(s) && !s.hasPassed) return idx;
    }
    return null;
  }

  private resetTrick(nextLeader: SeatIndex): void {
    this.tableCombo = null;
    this.lastPlayedBy = null;
    this.pendingChopPoints = 0;
    for (const s of this.seats) {
      s.hasPassed = false;
      if (s.lastAction === 'Bỏ lượt') {
        s.lastAction = null;
      }
    }
    this.currentTurnSeat = nextLeader;
  }

  private chopPointsForTarget(prev: EvaluatedCombo): number {
    if (prev.type === 'SINGLE' && prev.rank === 15) {
      return isRedSuit(prev.highCard.suit) ? 6 : 3;
    }
    if (prev.type === 'PAIR' && prev.rank === 15) {
      return prev.cards.reduce(
        (sum, c) => sum + (isRedSuit(c.suit) ? 6 : 3),
        0,
      );
    }
    if (prev.type === 'THREE_CONSECUTIVE_PAIRS') return 6;
    if (prev.type === 'FOUR_OF_A_KIND') return 8;
    if (prev.type === 'FOUR_CONSECUTIVE_PAIRS') return 12;
    return 0;
  }

  playCards(
    seatIndex: SeatIndex,
    cardIds: readonly string[],
    nowMs: number = Date.now(),
  ): PlayResult {
    if (this.phase !== 'PLAYING') {
      return { ok: false, error: 'Ván đấu chưa bắt đầu hoặc đã kết thúc.' };
    }
    const seat = this.seats[seatIndex];
    if (!this.isInRound(seat)) {
      return { ok: false, error: 'Bạn không thể đánh bài trong lượt này.' };
    }
    if (cardIds.length === 0) {
      return { ok: false, error: 'Vui lòng chọn lá bài để đánh.' };
    }

    // Verify player owns all selected cards
    const handMap = new Map(seat.hand.map((c) => [c.id, c]));
    const selectedCards: Card[] = [];
    const seen = new Set<string>();
    for (const id of cardIds) {
      if (seen.has(id)) {
        return { ok: false, error: 'Danh sách bài không hợp lệ.' };
      }
      seen.add(id);
      const card = handMap.get(id);
      if (!card) {
        return { ok: false, error: 'Lá bài không nằm trong tay bạn.' };
      }
      selectedCards.push(card);
    }

    const combo = evaluateCombo(selectedCards);
    if (!combo) {
      return { ok: false, error: 'Bộ bài không hợp lệ!' };
    }

    const isOnTurn = this.currentTurnSeat === seatIndex;
    const isOutOfTurn = !isOnTurn;

    if (this.tableCombo === null) {
      if (!isOnTurn) {
        return { ok: false, error: 'Chưa tới lượt của bạn.' };
      }
      if (
        this.mustIncludeCardId &&
        !combo.cards.some((c) => c.id === this.mustIncludeCardId)
      ) {
        return {
          ok: false,
          error: 'Lượt đầu tiên phải đánh kèm lá bài nhỏ nhất (3♠)!',
        };
      }
    } else {
      if (seat.hasPassed && !isOutOfTurn) {
        return { ok: false, error: 'Bạn đã bỏ lượt trong vòng này.' };
      }
      const beats = canBeat(combo, this.tableCombo, this.rules, {
        isOutOfTurn,
      });
      if (!beats) {
        if (isOutOfTurn) {
          return {
            ok: false,
            error:
              this.rules.region === 'TLMN'
                ? 'Chỉ có 4 Đôi Thông mới được chặt không cần vòng!'
                : 'Chưa tới lượt của bạn (Miền Trung không chặt cướp vòng).',
          };
        }
        return {
          ok: false,
          error: 'Bộ bài chưa đủ mạnh hoặc không đúng luật để đè!',
        };
      }
    }

    // Valid play! Apply state mutations
    const prevCombo = this.tableCombo;
    const prevPlayer = this.lastPlayedBy;
    const chop = prevCombo !== null && isChopMove(combo, prevCombo);

    // Out-of-turn 4 Đôi thông brings player back into the trick
    if (isOutOfTurn) {
      seat.hasPassed = false;
    }

    const removeSet = new Set(cardIds);
    seat.hand = seat.hand.filter((c) => !removeSet.has(c.id));
    seat.cardsPlayedCount += combo.length;
    seat.lastAction = getComboDisplayName(combo);
    this.mustIncludeCardId = null;

    this.tableCombo = combo;
    this.lastPlayedBy = seatIndex;
    for (const card of combo.cards) {
      if (card.rank === 15 && !this.playedTwos.some((t) => t.id === card.id)) {
        this.playedTwos.push(card);
      }
    }
    this.tablePlayHistory = [
      ...this.tablePlayHistory.slice(-7),
      {
        id: this.nextId('play'),
        seatIndex,
        combo,
        isChop: chop,
        victimSeat: chop && prevPlayer !== null ? prevPlayer : undefined,
        isNewTrick: prevCombo === null,
      },
    ];

    let emittedBanner: GameBanner | undefined;

    if (chop && prevCombo !== null && prevPlayer !== null && prevPlayer !== seatIndex) {
      const wasDoubleChop = this.pendingChopPoints > 0;
      const basePts = this.chopPointsForTarget(prevCombo);
      const totalChopPts = basePts + this.pendingChopPoints;
      this.pendingChopPoints = totalChopPts;

      this.roundChopDeltas[seatIndex] += totalChopPts;
      this.roundChopDeltas[prevPlayer] -= totalChopPts;

      const label = wasDoubleChop
        ? `Chặt chồng ${getComboDisplayName(prevCombo)} (+${totalChopPts})`
        : `${getComboDisplayName(combo)} chặt ${getComboDisplayName(prevCombo)} (+${totalChopPts})`;

      this.chopLog.push({
        chopperSeat: seatIndex,
        victimSeat: prevPlayer,
        points: totalChopPts,
        label,
      });

      const kind: BannerKind = wasDoubleChop ? 'DOUBLE_CHOP' : 'CHOP';
      emittedBanner = {
        id: this.nextId('banner'),
        kind,
        title: wasDoubleChop ? 'CHẶT CHỒNG!' : 'CHẶT HEO!',
        subtitle: `${seat.nickname} dùng ${getComboDisplayName(combo)} chặt ${this.seats[prevPlayer].nickname} (+${totalChopPts}đ)`,
        actorSeat: seatIndex,
      };
    } else if (combo.type === 'FOUR_OF_A_KIND') {
      emittedBanner = {
        id: this.nextId('banner'),
        kind: 'FOUR_OF_A_KIND',
        title: 'TỨ QUÝ!',
        subtitle: `${seat.nickname} tung ${getComboDisplayName(combo)}`,
        actorSeat: seatIndex,
      };
    } else if (combo.type === 'THREE_CONSECUTIVE_PAIRS') {
      emittedBanner = {
        id: this.nextId('banner'),
        kind: 'THREE_CONSECUTIVE_PAIRS',
        title: '3 ĐÔI THÔNG!',
        subtitle: `${seat.nickname} xuống 3 Đôi Thông`,
        actorSeat: seatIndex,
      };
    } else if (combo.type === 'FOUR_CONSECUTIVE_PAIRS') {
      emittedBanner = {
        id: this.nextId('banner'),
        kind: 'FOUR_CONSECUTIVE_PAIRS',
        title: '4 ĐÔI THÔNG!',
        subtitle: `${seat.nickname} tung 4 Đôi Thông uy lực`,
        actorSeat: seatIndex,
      };
    }

    // Check if player finished their hand
    if (seat.hand.length === 0) {
      seat.finishRank = this.nextFinishRank++;
      seat.lastAction =
        seat.finishRank === 1
          ? 'Về Nhất!'
          : PLACEMENT_LABELS[seat.finishRank - 1] ?? `Hạng ${seat.finishRank}`;

      if (seat.finishRank === 1) {
        this.lastWinnerSeat = seatIndex;

        if (this.rules.region === 'TLMT') {
          const congedNames: string[] = [];
          for (const other of this.seats) {
            if (
              other.seatIndex !== seatIndex &&
              this.isInRound(other) &&
              other.cardsPlayedCount === 0
            ) {
              other.isConged = true;
              other.lastAction = 'Cóng!';
              congedNames.push(other.nickname);
            }
          }
          if (congedNames.length > 0) {
            emittedBanner = {
              id: this.nextId('banner'),
              kind: 'CONG',
              title: 'CÓNG / CHÁY!',
              subtitle: `${congedNames.join(', ')} chưa đánh được lá nào!`,
              actorSeat: seatIndex,
            };
          }
        }
      }

      const remaining = this.seats.filter((s) => this.isInRound(s));
      if (remaining.length <= 1) {
        if (emittedBanner) this.lastBanner = emittedBanner;
        this.finishRound();
        return {
          ok: true,
          banner: emittedBanner ?? this.lastBanner ?? undefined,
          isChop: chop,
          roundEnded: true,
        };
      }
    }

    if (emittedBanner) {
      this.lastBanner = emittedBanner;
    }

    // Advance turn or reset trick if nobody else can respond
    const nextCandidate = this.nextUnpassedInRoundSeat(seatIndex);
    if (
      nextCandidate === null ||
      (nextCandidate === seatIndex && this.isInRound(seat))
    ) {
      const nextLeader = this.isInRound(seat)
        ? seatIndex
        : this.nextInRoundSeat(seatIndex);
      if (nextLeader === null) {
        this.finishRound();
        return {
          ok: true,
          banner: emittedBanner,
          isChop: chop,
          roundEnded: true,
        };
      }
      this.resetTrick(nextLeader);
    } else {
      this.currentTurnSeat = nextCandidate;
    }

    this.turnSeq += 1;
    this.turnStartTimeMs = nowMs;

    return {
      ok: true,
      banner: emittedBanner,
      isChop: chop,
      roundEnded: false,
    };
  }

  passTurn(seatIndex: SeatIndex, nowMs: number = Date.now()): ActionResult {
    if (this.phase !== 'PLAYING') {
      return { ok: false, error: 'Ván đấu không hoạt động.' };
    }
    if (this.currentTurnSeat !== seatIndex) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }
    if (this.tableCombo === null) {
      return { ok: false, error: 'Bạn đang giữ lượt đi đầu, không thể bỏ lượt!' };
    }

    const seat = this.seats[seatIndex];
    seat.hasPassed = true;
    seat.lastAction = 'Bỏ lượt';

    const unpassedInRound = this.seats.filter(
      (s) => this.isInRound(s) && !s.hasPassed,
    );

    if (unpassedInRound.length === 0) {
      // lastPlayedBy already finished; give lead to next active player clockwise ("Hưởng cái")
      const leaderAnchor = this.lastPlayedBy ?? seatIndex;
      const nextLeader = this.nextInRoundSeat(leaderAnchor);
      if (nextLeader === null) {
        this.finishRound();
        return { ok: true };
      }
      this.resetTrick(nextLeader);
    } else if (
      unpassedInRound.length === 1 &&
      unpassedInRound[0].seatIndex === this.lastPlayedBy
    ) {
      // Only the trick owner remains unpassed -> trick won
      this.resetTrick(this.lastPlayedBy);
    } else {
      const nextTurn = this.nextUnpassedInRoundSeat(seatIndex);
      if (nextTurn === null) {
        const nextLeader = this.nextInRoundSeat(this.lastPlayedBy ?? seatIndex);
        if (nextLeader === null) {
          this.finishRound();
          return { ok: true };
        }
        this.resetTrick(nextLeader);
      } else {
        this.currentTurnSeat = nextTurn;
      }
    }

    this.turnSeq += 1;
    this.turnStartTimeMs = nowMs;
    return { ok: true };
  }

  handleTurnTimeout(nowMs: number = Date.now()): PlayResult | ActionResult {
    if (this.phase !== 'PLAYING' || this.currentTurnSeat === null) {
      return { ok: false, error: 'Không có lượt hiện tại.' };
    }
    const seatIndex = this.currentTurnSeat;
    if (this.tableCombo === null) {
      const seat = this.seats[seatIndex];
      const moves = getValidBeatingMoves(seat.hand, null, this.rules, {
        mustIncludeCardId: this.mustIncludeCardId,
      });
      if (moves.length > 0) {
        return this.playCards(
          seatIndex,
          moves[0].cards.map((c) => c.id),
          nowMs,
        );
      }
      return { ok: false, error: 'Không tìm thấy nước đi hợp lệ.' };
    }
    return this.passTurn(seatIndex, nowMs);
  }

  private finishRound(): void {
    const activeSeats = this.seats.filter((s) => s.slotType !== 'OPEN');

    // Assign placement to last remaining non-conged player
    const lastActive = activeSeats.find((s) => this.isInRound(s));
    if (lastActive) {
      lastActive.finishRank = this.nextFinishRank++;
    }

    // Assign placements to conged players
    const congedSeats = activeSeats.filter((s) => s.isConged);
    for (const cs of congedSeats) {
      cs.finishRank = this.nextFinishRank++;
    }

    const firstSeat = activeSeats.find((s) => s.finishRank === 1) ?? activeSeats[0];
    const n = activeSeats.length;

    const baseTable: Record<number, number[]> = {
      2: [3, -3],
      3: [4, 0, -4],
      4: [6, 2, -2, -6],
    };
    const basePts = baseTable[n] ?? [6, 2, -2, -6];

    const roundDeltas: Record<SeatIndex, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
    const thoiMap = new Map<SeatIndex, ReturnType<typeof evaluateThoiPenalties>>();

    // Base placement points + chop points
    for (const seat of activeSeats) {
      const rank = seat.finishRank ?? n;
      roundDeltas[seat.seatIndex] += basePts[rank - 1] ?? 0;
      roundDeltas[seat.seatIndex] += this.roundChopDeltas[seat.seatIndex];
    }

    // Cóng penalty (-8 each to winner) and Thối penalty (paid to winner)
    for (const seat of activeSeats) {
      if (seat.seatIndex === firstSeat.seatIndex) {
        thoiMap.set(seat.seatIndex, []);
        continue;
      }

      if (seat.isConged) {
        roundDeltas[seat.seatIndex] -= 8;
        roundDeltas[firstSeat.seatIndex] += 8;
      }

      const thoi = evaluateThoiPenalties(seat.hand);
      thoiMap.set(seat.seatIndex, thoi);
      for (const item of thoi) {
        roundDeltas[seat.seatIndex] += item.points; // negative
        roundDeltas[firstSeat.seatIndex] -= item.points; // positive to winner
      }
    }

    const results: RoundSeatResult[] = activeSeats
      .map((seat) => {
        const placement = seat.finishRank ?? n;
        const delta = roundDeltas[seat.seatIndex];
        seat.score += delta;

        let placementLabel =
          PLACEMENT_LABELS[placement - 1] ?? `Hạng ${placement}`;
        if (n === 2) {
          placementLabel = placement === 1 ? 'Nhất' : 'Bét';
        } else if (n === 3 && placement === 3) {
          placementLabel = 'Bét';
        }

        return {
          seatIndex: seat.seatIndex,
          nickname: seat.nickname,
          avatar: seat.avatar,
          placement,
          placementLabel,
          roundDelta: delta,
          totalScore: seat.score,
          isToiTrang: false,
          isConged: seat.isConged,
          thoiPenalties: thoiMap.get(seat.seatIndex) ?? [],
          chopDelta: this.roundChopDeltas[seat.seatIndex],
          remainingCards: [...seat.hand],
        };
      })
      .sort((a, b) => a.placement - b.placement);

    this.roundResults = results;
    this.tableCombo = null;
    this.currentTurnSeat = null;
    this.phase = 'ROUND_END';
  }

  returnToLobby(): void {
    this.phase = 'LOBBY';
    this.tableCombo = null;
    this.tablePlayHistory = [];
    this.playedTwos = [];
    this.currentTurnSeat = null;
    this.lastPlayedBy = null;
    this.mustIncludeCardId = null;
    this.lastBanner = null;
    this.roundResults = null;
    this.chopLog = [];
    for (const s of this.seats) {
      s.hand = [];
      s.hasPassed = false;
      s.finishRank = null;
      s.isConged = false;
      s.cardsPlayedCount = 0;
      s.lastAction = null;
      if (s.slotType === 'HUMAN' && !s.isHost) {
        s.isReady = false;
      }
    }
  }

  findHumanSeatByPlayerId(playerId: string): SeatIndex | null {
    const seat = this.seats.find(
      (s) => s.slotType === 'HUMAN' && s.playerId === playerId,
    );
    return seat ? seat.seatIndex : null;
  }

  getPublicSeats(): PublicSeatState[] {
    return this.seats.map((seat) => ({
      seatIndex: seat.seatIndex,
      slotType: seat.slotType,
      playerId: seat.playerId,
      nickname: seat.nickname,
      avatar: seat.avatar,
      isHost: seat.isHost,
      isReady: seat.isReady,
      isOnline: seat.isOnline,
      cardCount: seat.hand.length,
      hasPassed: seat.hasPassed,
      finishRank: seat.finishRank,
      isConged: seat.isConged,
      score: seat.score,
      lastAction: seat.lastAction,
      revealedHand:
        this.phase === 'ROUND_END' ? [...seat.hand] : undefined,
    }));
  }

  getPrivateHandSnapshot(playerId: string): {
    seatIndex: SeatIndex;
    hand: Card[];
    mustIncludeCardId: string | null;
  } | null {
    const seat = this.seats.find(
      (s) => s.slotType === 'HUMAN' && s.playerId === playerId,
    );
    if (!seat) return null;
    return {
      seatIndex: seat.seatIndex,
      hand: [...seat.hand],
      mustIncludeCardId:
        this.currentTurnSeat === seat.seatIndex ? this.mustIncludeCardId : null,
    };
  }

  getSanitizedStateForPlayer(
    viewerSeat: SeatIndex,
    nowMs: number = Date.now(),
  ): SanitizedRoomState {
    const elapsed =
      this.phase === 'PLAYING' ? Math.max(0, nowMs - this.turnStartTimeMs) : 0;
    const remainingMs =
      this.phase === 'PLAYING'
        ? Math.max(0, this.turnDurationMs - elapsed)
        : 0;

    const sanitizedSeats: SanitizedSeat[] = this.seats.map((seat) => ({
      seatIndex: seat.seatIndex,
      slotType: seat.slotType,
      nickname: seat.nickname,
      avatar: seat.avatar,
      isHost: seat.isHost,
      isReady: seat.isReady,
      isOnline: seat.isOnline,
      cardCount: seat.hand.length,
      hasPassed: seat.hasPassed,
      finishRank: seat.finishRank,
      isConged: seat.isConged,
      score: seat.score,
      lastAction: seat.lastAction,
      revealedHand:
        this.phase === 'ROUND_END' ? [...seat.hand] : undefined,
    }));

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      rules: { ...this.rules },
      roundNumber: this.roundNumber,
      mySeat: viewerSeat,
      myHand: [...this.seats[viewerSeat].hand],
      seats: sanitizedSeats,
      currentTurnSeat: this.currentTurnSeat,
      turnSeq: this.turnSeq,
      turnDurationMs: this.turnDurationMs,
      turnRemainingMs: remainingMs,
      tableCombo: this.tableCombo ? { ...this.tableCombo } : null,
      tablePlayHistory: [...this.tablePlayHistory],
      playedTwos: [...this.playedTwos],
      lastPlayedBy: this.lastPlayedBy,
      mustIncludeCardId:
        this.currentTurnSeat === viewerSeat ? this.mustIncludeCardId : null,
      lastBanner: this.lastBanner,
      roundResults: this.roundResults,
      chopLog: [...this.chopLog],
    };
  }
}
