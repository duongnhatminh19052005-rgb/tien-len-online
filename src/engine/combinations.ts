import { cardPower, isRedSuit } from './deck';
import type { Card, ComboType, EvaluatedCombo, GameRules, Rank } from './types';

function isConsecutiveRanks(ranks: number[]): boolean {
  for (let i = 1; i < ranks.length; i++) {
    if (ranks[i] !== ranks[i - 1] + 1) return false;
  }
  return true;
}

export function evaluateCombo(cards: readonly Card[]): EvaluatedCombo | null {
  if (cards.length === 0) return null;

  const seenIds = new Set<string>();
  for (const c of cards) {
    if (seenIds.has(c.id)) return null;
    seenIds.add(c.id);
  }

  const sorted = [...cards].sort((a, b) => cardPower(a) - cardPower(b));
  const len = sorted.length;
  const highCard = sorted[len - 1];

  if (len === 1) {
    return {
      type: 'SINGLE',
      cards: sorted,
      highCard,
      length: 1,
      rank: highCard.rank,
    };
  }

  if (len === 2) {
    if (sorted[0].rank === sorted[1].rank) {
      return {
        type: 'PAIR',
        cards: sorted,
        highCard,
        length: 2,
        rank: highCard.rank,
      };
    }
    return null;
  }

  if (len === 3) {
    if (sorted[0].rank === sorted[1].rank && sorted[1].rank === sorted[2].rank) {
      return {
        type: 'TRIPLE',
        cards: sorted,
        highCard,
        length: 3,
        rank: highCard.rank,
      };
    }
  }

  if (len === 4) {
    if (
      sorted[0].rank === sorted[1].rank &&
      sorted[1].rank === sorted[2].rank &&
      sorted[2].rank === sorted[3].rank
    ) {
      return {
        type: 'FOUR_OF_A_KIND',
        cards: sorted,
        highCard,
        length: 4,
        rank: highCard.rank,
      };
    }
  }

  // Consecutive pairs (3 Đôi thông = 6 cards, 4 Đôi thông = 8 cards)
  if ((len === 6 || len === 8) && sorted.every((c) => c.rank < 15)) {
    const pairRanks: number[] = [];
    let allPairs = true;
    for (let i = 0; i < len; i += 2) {
      if (sorted[i].rank !== sorted[i + 1].rank) {
        allPairs = false;
        break;
      }
      pairRanks.push(sorted[i].rank);
    }
    if (allPairs && isConsecutiveRanks(pairRanks)) {
      return {
        type: len === 6 ? 'THREE_CONSECUTIVE_PAIRS' : 'FOUR_CONSECUTIVE_PAIRS',
        cards: sorted,
        highCard,
        length: len,
        rank: highCard.rank,
      };
    }
  }

  // Straight (Sảnh): 3+ consecutive ranks, never includes 2 (rank 15)
  if (len >= 3 && sorted.every((c) => c.rank < 15)) {
    const ranks = sorted.map((c) => c.rank);
    if (isConsecutiveRanks(ranks)) {
      return {
        type: 'STRAIGHT',
        cards: sorted,
        highCard,
        length: len,
        rank: highCard.rank,
      };
    }
  }

  return null;
}

export function isBomb(combo: EvaluatedCombo): boolean {
  return (
    combo.type === 'THREE_CONSECUTIVE_PAIRS' ||
    combo.type === 'FOUR_OF_A_KIND' ||
    combo.type === 'FOUR_CONSECUTIVE_PAIRS'
  );
}

export function isChopMove(play: EvaluatedCombo, prev: EvaluatedCombo): boolean {
  if (!isBomb(play)) return false;
  if (prev.type === 'SINGLE' && prev.rank === 15) return true;
  if (prev.type === 'PAIR' && prev.rank === 15) return true;
  return isBomb(prev);
}

function sameSuitTuple(a: Card[], b: Card[]): boolean {
  const sa = a.map((c) => c.suit).sort((x, y) => x - y);
  const sb = b.map((c) => c.suit).sort((x, y) => x - y);
  return sa.length === sb.length && sa.every((s, idx) => s === sb[idx]);
}

function sameColorTuple(a: Card[], b: Card[]): boolean {
  const ca = a.map((c) => (isRedSuit(c.suit) ? 1 : 0)).sort((x, y) => x - y);
  const cb = b.map((c) => (isRedSuit(c.suit) ? 1 : 0)).sort((x, y) => x - y);
  return ca.length === cb.length && ca.every((c, idx) => c === cb[idx]);
}

export function canBeat(
  play: EvaluatedCombo,
  prev: EvaluatedCombo,
  rules: GameRules,
  options?: { isOutOfTurn?: boolean },
): boolean {
  const isOutOfTurn = options?.isOutOfTurn ?? false;

  if (isOutOfTurn) {
    // Only 4 Đôi thông in TLMN can chop out of turn
    if (rules.region !== 'TLMN' || play.type !== 'FOUR_CONSECUTIVE_PAIRS') {
      return false;
    }
    if (prev.type === 'SINGLE' && prev.rank === 15) return true;
    if (prev.type === 'PAIR' && prev.rank === 15) return true;
    if (prev.type === 'THREE_CONSECUTIVE_PAIRS') return true;
    if (prev.type === 'FOUR_OF_A_KIND') return true;
    if (prev.type === 'FOUR_CONSECUTIVE_PAIRS') {
      return cardPower(play.highCard) > cardPower(prev.highCard);
    }
    return false;
  }

  // Bomb chopping rules (in-turn)
  if (play.type === 'THREE_CONSECUTIVE_PAIRS') {
    if (prev.type === 'SINGLE' && prev.rank === 15) return true;
    if (prev.type === 'THREE_CONSECUTIVE_PAIRS') {
      return cardPower(play.highCard) > cardPower(prev.highCard);
    }
    return false;
  }

  if (play.type === 'FOUR_OF_A_KIND') {
    if (prev.type === 'SINGLE' && prev.rank === 15) return true;
    if (prev.type === 'PAIR' && prev.rank === 15) return true;
    if (prev.type === 'THREE_CONSECUTIVE_PAIRS') return true;
    if (prev.type === 'FOUR_OF_A_KIND') {
      return play.rank > prev.rank;
    }
    return false;
  }

  if (play.type === 'FOUR_CONSECUTIVE_PAIRS') {
    if (prev.type === 'SINGLE' && prev.rank === 15) return true;
    if (prev.type === 'PAIR' && prev.rank === 15) return true;
    if (prev.type === 'THREE_CONSECUTIVE_PAIRS') return true;
    if (prev.type === 'FOUR_OF_A_KIND') return true;
    if (prev.type === 'FOUR_CONSECUTIVE_PAIRS') {
      return cardPower(play.highCard) > cardPower(prev.highCard);
    }
    return false;
  }

  // Non-bomb plays must match type and length
  if (play.type !== prev.type || play.length !== prev.length) {
    return false;
  }

  if (rules.region === 'TLMN') {
    return cardPower(play.highCard) > cardPower(prev.highCard);
  }

  // TLMT (Tiến Lên Miền Trung)
  if (play.type === 'SINGLE') {
    if (play.rank === 15 && prev.rank < 15) return true;
    if (play.rank === 15 && prev.rank === 15) {
      return play.highCard.suit > prev.highCard.suit;
    }
    if (prev.rank === 15) return false;
    if (play.rank <= prev.rank) return false;
    if (rules.tlmtSubRule === 'SAME_SUIT') {
      return play.highCard.suit === prev.highCard.suit;
    }
    return isRedSuit(play.highCard.suit) === isRedSuit(prev.highCard.suit);
  }

  if (play.type === 'PAIR') {
    if (play.rank === 15 && prev.rank < 15) return true;
    if (play.rank === 15 && prev.rank === 15) {
      return cardPower(play.highCard) > cardPower(prev.highCard);
    }
    if (prev.rank === 15) return false;
    if (play.rank <= prev.rank) return false;
    if (rules.tlmtSubRule === 'SAME_SUIT') {
      return sameSuitTuple(play.cards, prev.cards);
    }
    return sameColorTuple(play.cards, prev.cards);
  }

  if (play.type === 'TRIPLE') {
    return play.rank > prev.rank;
  }

  if (play.type === 'STRAIGHT') {
    if (play.highCard.rank <= prev.highCard.rank) return false;
    if (rules.tlmtSubRule === 'SAME_SUIT') {
      if (play.highCard.suit !== prev.highCard.suit) return false;
      const prevFlushSuit = prev.cards[0].suit;
      const prevIsFlush = prev.cards.every((c) => c.suit === prevFlushSuit);
      if (prevIsFlush) {
        return play.cards.every((c) => c.suit === prevFlushSuit);
      }
      return true;
    }
    // SAME_COLOR
    const prevHighRed = isRedSuit(prev.highCard.suit);
    if (isRedSuit(play.highCard.suit) !== prevHighRed) return false;
    const prevFirstRed = isRedSuit(prev.cards[0].suit);
    const prevIsAllSameColor = prev.cards.every(
      (c) => isRedSuit(c.suit) === prevFirstRed,
    );
    if (prevIsAllSameColor) {
      return play.cards.every((c) => isRedSuit(c.suit) === prevFirstRed);
    }
    return true;
  }

  return false;
}

function groupByRank(hand: readonly Card[]): Map<Rank, Card[]> {
  const map = new Map<Rank, Card[]>();
  const sorted = [...hand].sort((a, b) => cardPower(a) - cardPower(b));
  for (const card of sorted) {
    const bucket = map.get(card.rank);
    if (bucket) {
      bucket.push(card);
    } else {
      map.set(card.rank, [card]);
    }
  }
  return map;
}

function chooseK<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const results: T[][] = [];
  const walk = (start: number, acc: T[]) => {
    if (acc.length === k) {
      results.push([...acc]);
      return;
    }
    for (let i = start; i <= items.length - (k - acc.length); i++) {
      acc.push(items[i]);
      walk(i + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);
  return results;
}

function generateAllCombosOfTypes(
  hand: readonly Card[],
  allowedTypes: Set<ComboType>,
  exactStraightLength?: number,
): EvaluatedCombo[] {
  const byRank = groupByRank(hand);
  const results: EvaluatedCombo[] = [];

  if (allowedTypes.has('SINGLE')) {
    for (const c of hand) {
      const combo = evaluateCombo([c]);
      if (combo) results.push(combo);
    }
  }

  if (allowedTypes.has('PAIR')) {
    for (const cards of byRank.values()) {
      if (cards.length >= 2) {
        for (const pair of chooseK(cards, 2)) {
          const combo = evaluateCombo(pair);
          if (combo) results.push(combo);
        }
      }
    }
  }

  if (allowedTypes.has('TRIPLE')) {
    for (const cards of byRank.values()) {
      if (cards.length >= 3) {
        for (const triple of chooseK(cards, 3)) {
          const combo = evaluateCombo(triple);
          if (combo) results.push(combo);
        }
      }
    }
  }

  if (allowedTypes.has('FOUR_OF_A_KIND')) {
    for (const cards of byRank.values()) {
      if (cards.length === 4) {
        const combo = evaluateCombo(cards);
        if (combo) results.push(combo);
      }
    }
  }

  if (allowedTypes.has('STRAIGHT')) {
    const minLen = exactStraightLength ?? 3;
    const maxLen = exactStraightLength ?? 12;
    for (let len = minLen; len <= maxLen; len++) {
      for (let startRank = 3; startRank <= 15 - len; startRank++) {
        const buckets: Card[][] = [];
        let possible = true;
        for (let r = startRank; r < startRank + len; r++) {
          const bucket = byRank.get(r as Rank);
          if (!bucket || bucket.length === 0) {
            possible = false;
            break;
          }
          buckets.push(bucket);
        }
        if (!possible) continue;

        const expand = (idx: number, acc: Card[]) => {
          if (idx === buckets.length) {
            const combo = evaluateCombo(acc);
            if (combo) results.push(combo);
            return;
          }
          for (const card of buckets[idx]) {
            acc.push(card);
            expand(idx + 1, acc);
            acc.pop();
          }
        };
        expand(0, []);
      }
    }
  }

  const generateConsecutivePairs = (pairCount: 3 | 4) => {
    for (let startRank = 3; startRank <= 15 - pairCount; startRank++) {
      const pairBuckets: Card[][][] = [];
      let possible = true;
      for (let r = startRank; r < startRank + pairCount; r++) {
        const bucket = byRank.get(r as Rank);
        if (!bucket || bucket.length < 2) {
          possible = false;
          break;
        }
        pairBuckets.push(chooseK(bucket, 2));
      }
      if (!possible) continue;

      const expand = (idx: number, acc: Card[]) => {
        if (idx === pairBuckets.length) {
          const combo = evaluateCombo(acc);
          if (combo) results.push(combo);
          return;
        }
        for (const pair of pairBuckets[idx]) {
          acc.push(pair[0], pair[1]);
          expand(idx + 1, acc);
          acc.pop();
          acc.pop();
        }
      };
      expand(0, []);
    }
  };

  if (allowedTypes.has('THREE_CONSECUTIVE_PAIRS')) {
    generateConsecutivePairs(3);
  }

  if (allowedTypes.has('FOUR_CONSECUTIVE_PAIRS')) {
    generateConsecutivePairs(4);
  }

  return results;
}

const COMBO_ORDER: Record<ComboType, number> = {
  SINGLE: 1,
  PAIR: 2,
  TRIPLE: 3,
  STRAIGHT: 4,
  THREE_CONSECUTIVE_PAIRS: 5,
  FOUR_OF_A_KIND: 6,
  FOUR_CONSECUTIVE_PAIRS: 7,
};

export function getValidBeatingMoves(
  hand: readonly Card[],
  tableCombo: EvaluatedCombo | null,
  rules: GameRules,
  options?: { mustIncludeCardId?: string | null; isOutOfTurn?: boolean },
): EvaluatedCombo[] {
  const mustIncludeId = options?.mustIncludeCardId ?? null;
  const isOutOfTurn = options?.isOutOfTurn ?? false;

  let candidates: EvaluatedCombo[];

  if (tableCombo === null) {
    if (isOutOfTurn) return [];
    const allTypes = new Set<ComboType>([
      'SINGLE',
      'PAIR',
      'TRIPLE',
      'STRAIGHT',
      'THREE_CONSECUTIVE_PAIRS',
      'FOUR_OF_A_KIND',
      'FOUR_CONSECUTIVE_PAIRS',
    ]);
    candidates = generateAllCombosOfTypes(hand, allTypes);
  } else if (isOutOfTurn) {
    if (rules.region !== 'TLMN') return [];
    const outTypes = new Set<ComboType>(['FOUR_CONSECUTIVE_PAIRS']);
    candidates = generateAllCombosOfTypes(hand, outTypes).filter((c) =>
      canBeat(c, tableCombo, rules, { isOutOfTurn: true }),
    );
  } else {
    const targetTypes = new Set<ComboType>([
      tableCombo.type,
      'THREE_CONSECUTIVE_PAIRS',
      'FOUR_OF_A_KIND',
      'FOUR_CONSECUTIVE_PAIRS',
    ]);
    const exactLen =
      tableCombo.type === 'STRAIGHT' ? tableCombo.length : undefined;
    candidates = generateAllCombosOfTypes(hand, targetTypes, exactLen).filter(
      (c) => canBeat(c, tableCombo, rules, { isOutOfTurn: false }),
    );
  }

  const dedup = new Map<string, EvaluatedCombo>();
  for (const combo of candidates) {
    if (mustIncludeId && !combo.cards.some((c) => c.id === mustIncludeId)) {
      continue;
    }
    const key = combo.cards.map((c) => c.id).join(',');
    if (!dedup.has(key)) {
      dedup.set(key, combo);
    }
  }

  return [...dedup.values()].sort((a, b) => {
    const typeDiff = COMBO_ORDER[a.type] - COMBO_ORDER[b.type];
    if (typeDiff !== 0) return typeDiff;
    if (a.length !== b.length) return a.length - b.length;
    return cardPower(a.highCard) - cardPower(b.highCard);
  });
}

export function getComboDisplayName(combo: EvaluatedCombo): string {
  switch (combo.type) {
    case 'SINGLE':
      if (combo.rank === 15) {
        return isRedSuit(combo.highCard.suit) ? 'Heo Đỏ' : 'Heo Đen';
      }
      return 'Lá lẻ';
    case 'PAIR':
      return combo.rank === 15 ? 'Đôi Heo' : 'Đôi';
    case 'TRIPLE':
      return combo.rank === 15 ? 'Sám Cô Heo' : 'Sám cô';
    case 'STRAIGHT':
      return `Sảnh ${combo.length} lá`;
    case 'THREE_CONSECUTIVE_PAIRS':
      return '3 Đôi Thông';
    case 'FOUR_CONSECUTIVE_PAIRS':
      return '4 Đôi Thông';
    case 'FOUR_OF_A_KIND':
      return combo.rank === 15 ? 'Tứ Quý Heo' : 'Tứ Quý';
  }
}
