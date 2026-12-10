import { cardPower, isRedSuit } from './deck';
import type { Card, GameRules, Rank, ThoiPenaltyItem, ToiTrangType } from './types';

function countByRank(hand: readonly Card[]): Map<Rank, Card[]> {
  const map = new Map<Rank, Card[]>();
  for (const card of hand) {
    const arr = map.get(card.rank);
    if (arr) {
      arr.push(card);
    } else {
      map.set(card.rank, [card]);
    }
  }
  return map;
}

export function detectToiTrang(
  hand: readonly Card[],
  rules: GameRules,
): { type: ToiTrangType; label: string } | null {
  if (rules.region !== 'TLMN' || hand.length !== 13) {
    return null;
  }

  const byRank = countByRank(hand);

  // 1. Sảnh Rồng (3..A present)
  let hasDragon = true;
  for (let r = 3; r <= 14; r++) {
    if (!byRank.has(r as Rank)) {
      hasDragon = false;
      break;
    }
  }
  if (hasDragon) {
    return { type: 'DRAGON_STRAIGHT', label: 'Sảnh Rồng (3 → A)' };
  }

  // 2. Tứ Quý 2
  if ((byRank.get(15)?.length ?? 0) === 4) {
    return { type: 'FOUR_TWOS', label: 'Tứ Quý Heo (2)' };
  }

  // 3. 5 Đôi Thông (5 consecutive ranks < 15 with >= 2 cards)
  let consecutivePairs = 0;
  for (let r = 3; r <= 14; r++) {
    if ((byRank.get(r as Rank)?.length ?? 0) >= 2) {
      consecutivePairs++;
      if (consecutivePairs >= 5) {
        return { type: 'FIVE_CONSECUTIVE_PAIRS', label: '5 Đôi Thông' };
      }
    } else {
      consecutivePairs = 0;
    }
  }

  // 4. 6 Đôi (including pairs inside triples/quads)
  let pairTotal = 0;
  for (const cards of byRank.values()) {
    pairTotal += Math.floor(cards.length / 2);
  }
  if (pairTotal >= 6) {
    return { type: 'SIX_PAIRS', label: '6 Đôi' };
  }

  // 5. 4 Sám Cô
  let tripleCount = 0;
  for (const cards of byRank.values()) {
    if (cards.length >= 3) tripleCount++;
  }
  if (tripleCount >= 4) {
    return { type: 'FOUR_TRIPLES', label: '4 Sám Cô' };
  }

  return null;
}

export function evaluateThoiPenalties(hand: readonly Card[]): ThoiPenaltyItem[] {
  if (hand.length === 0) return [];

  const remaining = [...hand].sort((a, b) => cardPower(a) - cardPower(b));
  const usedIds = new Set<string>();
  const penalties: ThoiPenaltyItem[] = [];

  const availableByRank = () => {
    const map = new Map<Rank, Card[]>();
    for (const c of remaining) {
      if (usedIds.has(c.id)) continue;
      const list = map.get(c.rank);
      if (list) list.push(c);
      else map.set(c.rank, [c]);
    }
    return map;
  };

  // 1. 4 Đôi thông (-12)
  for (let start = 3; start <= 11; start++) {
    const map = availableByRank();
    const taken: Card[] = [];
    let ok = true;
    for (let r = start; r < start + 4; r++) {
      const bucket = map.get(r as Rank);
      if (!bucket || bucket.length < 2) {
        ok = false;
        break;
      }
      taken.push(bucket[0], bucket[1]);
    }
    if (ok) {
      for (const c of taken) usedIds.add(c.id);
      penalties.push({ label: 'Thối 4 Đôi Thông', points: -12, cards: taken });
    }
  }

  // 2. Tứ Quý (-8)
  {
    const map = availableByRank();
    for (const [rank, cards] of map.entries()) {
      if (cards.length === 4) {
        for (const c of cards) usedIds.add(c.id);
        penalties.push({
          label: rank === 15 ? 'Thối Tứ Quý Heo' : 'Thối Tứ Quý',
          points: -8,
          cards: [...cards],
        });
      }
    }
  }

  // 3. 3 Đôi thông (-6)
  for (let start = 3; start <= 12; start++) {
    const map = availableByRank();
    const taken: Card[] = [];
    let ok = true;
    for (let r = start; r < start + 3; r++) {
      const bucket = map.get(r as Rank);
      if (!bucket || bucket.length < 2) {
        ok = false;
        break;
      }
      taken.push(bucket[0], bucket[1]);
    }
    if (ok) {
      for (const c of taken) usedIds.add(c.id);
      penalties.push({ label: 'Thối 3 Đôi Thông', points: -6, cards: taken });
    }
  }

  // 4. Remaining 2s (Heo Đỏ -6, Heo Đen -3)
  for (const c of remaining) {
    if (usedIds.has(c.id) || c.rank !== 15) continue;
    usedIds.add(c.id);
    if (isRedSuit(c.suit)) {
      penalties.push({ label: 'Thối Heo Đỏ', points: -6, cards: [c] });
    } else {
      penalties.push({ label: 'Thối Heo Đen', points: -3, cards: [c] });
    }
  }

  return penalties;
}
