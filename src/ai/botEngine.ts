import {
  evaluateCombo,
  getValidBeatingMoves,
  isBomb,
  isChopMove,
} from '../engine/combinations';
import { cardPower, sortCards } from '../engine/deck';
import type { Card, EvaluatedCombo, GameRules, Rank } from '../engine/types';

export interface HandPartition {
  bombs: EvaluatedCombo[];
  twos: Card[];
  straights: EvaluatedCombo[];
  triples: EvaluatedCombo[];
  pairs: EvaluatedCombo[];
  singles: EvaluatedCombo[];
  bombCardIds: Set<string>;
  straightCardIds: Set<string>;
  tripleCardIds: Set<string>;
}

export interface BotContext {
  mustIncludeCardId: string | null;
  opponentCardCounts: number[];
  nextOpponentCardCount: number;
  isOutOfTurn?: boolean;
}

export function partitionHand(hand: readonly Card[]): HandPartition {
  const sorted = sortCards(hand, 'rank');
  const usedIds = new Set<string>();

  const bombs: EvaluatedCombo[] = [];
  const bombCardIds = new Set<string>();
  const straightCardIds = new Set<string>();
  const tripleCardIds = new Set<string>();

  const getAvailByRank = () => {
    const map = new Map<Rank, Card[]>();
    for (const c of sorted) {
      if (usedIds.has(c.id)) continue;
      const list = map.get(c.rank);
      if (list) list.push(c);
      else map.set(c.rank, [c]);
    }
    return map;
  };

  // 1. Extract 4 Đôi thông
  for (let start = 3; start <= 11; start++) {
    const map = getAvailByRank();
    const cards: Card[] = [];
    let ok = true;
    for (let r = start; r < start + 4; r++) {
      const bucket = map.get(r as Rank);
      if (!bucket || bucket.length < 2) {
        ok = false;
        break;
      }
      cards.push(bucket[0], bucket[1]);
    }
    if (ok) {
      const combo = evaluateCombo(cards);
      if (combo) {
        bombs.push(combo);
        for (const c of cards) {
          usedIds.add(c.id);
          bombCardIds.add(c.id);
        }
      }
    }
  }

  // 2. Extract Tứ Quý
  {
    const map = getAvailByRank();
    for (const cards of map.values()) {
      if (cards.length === 4) {
        const combo = evaluateCombo(cards);
        if (combo) {
          bombs.push(combo);
          for (const c of cards) {
            usedIds.add(c.id);
            bombCardIds.add(c.id);
          }
        }
      }
    }
  }

  // 3. Extract 3 Đôi thông
  for (let start = 3; start <= 12; start++) {
    const map = getAvailByRank();
    const cards: Card[] = [];
    let ok = true;
    for (let r = start; r < start + 3; r++) {
      const bucket = map.get(r as Rank);
      if (!bucket || bucket.length < 2) {
        ok = false;
        break;
      }
      cards.push(bucket[0], bucket[1]);
    }
    if (ok) {
      const combo = evaluateCombo(cards);
      if (combo) {
        bombs.push(combo);
        for (const c of cards) {
          usedIds.add(c.id);
          bombCardIds.add(c.id);
        }
      }
    }
  }

  // 4. Separate remaining 2s (Heo)
  const twos: Card[] = [];
  for (const c of sorted) {
    if (!usedIds.has(c.id) && c.rank === 15) {
      twos.push(c);
      usedIds.add(c.id);
    }
  }

  // 5. Greedily extract longest straights (excluding 2s)
  const straights: EvaluatedCombo[] = [];
  let foundStraight = true;
  while (foundStraight) {
    foundStraight = false;
    const map = getAvailByRank();
    let bestRun: Card[] | null = null;

    for (let start = 3; start <= 12; start++) {
      const run: Card[] = [];
      for (let r = start; r <= 14; r++) {
        const bucket = map.get(r as Rank);
        if (!bucket || bucket.length === 0) break;
        // Prefer picking from ranks that have extras or singles over breaking triples when equal
        run.push(bucket[0]);
      }
      if (run.length >= 3 && (!bestRun || run.length > bestRun.length)) {
        bestRun = run;
      }
    }

    if (bestRun) {
      const combo = evaluateCombo(bestRun);
      if (combo) {
        straights.push(combo);
        for (const c of bestRun) {
          usedIds.add(c.id);
          straightCardIds.add(c.id);
        }
        foundStraight = true;
      }
    }
  }

  // 6. Triples
  const triples: EvaluatedCombo[] = [];
  {
    const map = getAvailByRank();
    for (const cards of map.values()) {
      if (cards.length >= 3) {
        const group = cards.slice(0, 3);
        const combo = evaluateCombo(group);
        if (combo) {
          triples.push(combo);
          for (const c of group) {
            usedIds.add(c.id);
            tripleCardIds.add(c.id);
          }
        }
      }
    }
  }

  // 7. Pairs
  const pairs: EvaluatedCombo[] = [];
  {
    const map = getAvailByRank();
    for (const cards of map.values()) {
      if (cards.length >= 2) {
        const group = cards.slice(0, 2);
        const combo = evaluateCombo(group);
        if (combo) {
          pairs.push(combo);
          for (const c of group) usedIds.add(c.id);
        }
      }
    }
  }

  // 8. Singles
  const singles: EvaluatedCombo[] = [];
  for (const c of sorted) {
    if (!usedIds.has(c.id)) {
      const combo = evaluateCombo([c]);
      if (combo) singles.push(combo);
    }
  }

  return {
    bombs,
    twos,
    straights,
    triples,
    pairs,
    singles,
    bombCardIds,
    straightCardIds,
    tripleCardIds,
  };
}

function comboKey(combo: EvaluatedCombo): string {
  return combo.cards.map((c) => c.id).join(',');
}

export function chooseBotMove(
  hand: readonly Card[],
  tableCombo: EvaluatedCombo | null,
  rules: GameRules,
  context: BotContext,
): Card[] | null {
  if (hand.length === 0) return null;

  const moves = getValidBeatingMoves(hand, tableCombo, rules, {
    mustIncludeCardId: context.mustIncludeCardId,
    isOutOfTurn: context.isOutOfTurn,
  });

  if (moves.length === 0) return null;

  // Out-of-turn TLMN 4 Đôi thông chop
  if (context.isOutOfTurn && tableCombo !== null) {
    const chop = moves.find((m) => isChopMove(m, tableCombo));
    return chop ? chop.cards : null;
  }

  // Immediate win in 1 play
  const winningMove = moves.find((m) => m.cards.length === hand.length);
  if (winningMove) {
    return winningMove.cards;
  }

  const partition = partitionHand(hand);
  const partitionKeys = new Set<string>([
    ...partition.straights.map(comboKey),
    ...partition.triples.map(comboKey),
    ...partition.pairs.map(comboKey),
    ...partition.singles.map(comboKey),
  ]);

  const activeOppCounts = context.opponentCardCounts.filter((c) => c > 0);
  const minOppCards =
    activeOppCounts.length > 0 ? Math.min(...activeOppCounts) : 13;

  // Leading a trick
  if (tableCombo === null) {
    // 2-move finish check: play strong control card if remaining cards form 1 valid combo
    if (hand.length <= 7) {
      for (const m of moves) {
        if (m.rank >= 14 || isBomb(m)) {
          const used = new Set(m.cards.map((c) => c.id));
          const rem = hand.filter((c) => !used.has(c.id));
          if (rem.length > 0 && evaluateCombo(rem) !== null) {
            return m.cards;
          }
        }
      }
    }

    // Must include 3♠ / lowest card on first turn of Round 1
    if (context.mustIncludeCardId) {
      let bestLead = moves[0];
      let bestScore = -Infinity;
      for (const m of moves) {
        let score = m.length * 40 - cardPower(m.highCard) * 0.4;
        if (isBomb(m)) score -= 400;
        if (m.cards.some((c) => c.rank === 15)) score -= 250;
        if (partitionKeys.has(comboKey(m))) score += 80;
        if (score > bestScore) {
          bestScore = score;
          bestLead = m;
        }
      }
      return bestLead.cards;
    }

    // Anti-1-card threat: avoid feeding low singles!
    if (minOppCards === 1 || context.nextOpponentCardCount === 1) {
      const multiPool = [
        ...partition.straights,
        ...partition.triples,
        ...partition.pairs,
      ];
      if (multiPool.length > 0) {
        return multiPool[0].cards;
      }
      // If forced to play single, play the strongest single to block!
      const nonBombMoves = moves.filter((m) => !isBomb(m));
      if (nonBombMoves.length > 0) {
        return nonBombMoves[nonBombMoves.length - 1].cards;
      }
    }

    // Anti-2-card threat: avoid feeding weak pairs
    if (minOppCards === 2) {
      const safePool = [...partition.straights, ...partition.triples];
      if (safePool.length > 0) return safePool[0].cards;
    }

    // Normal lead: clear multi-card non-bomb combos first, then weakest single, preserving 2s and bombs
    const structuredLeads = [
      ...partition.straights,
      ...partition.triples,
      ...partition.pairs,
      ...partition.singles,
    ];
    if (structuredLeads.length > 0) {
      // Pick weakest rank among partitioned combos, lightly favoring longer combos
      let chosen = structuredLeads[0];
      let bestScore = -Infinity;
      for (const m of structuredLeads) {
        let score = 100 - m.rank * 6 - cardPower(m.highCard) * 0.25;
        if (m.type === 'STRAIGHT') score += 28;
        if (m.type === 'TRIPLE') score += 22;
        if (m.type === 'PAIR') score += 14;
        if (score > bestScore) {
          bestScore = score;
          chosen = m;
        }
      }
      return chosen.cards;
    }

    // Only 2s or bombs left
    if (partition.twos.length >= 2) {
      const pair2 = evaluateCombo(partition.twos.slice(0, 2));
      if (pair2) return pair2.cards;
    }
    if (partition.twos.length > 0) {
      return [partition.twos[0]];
    }
    return moves[0].cards;
  }

  // Responding to an existing tableCombo
  let bestMove: EvaluatedCombo | null = null;
  let bestScore = -Infinity;

  for (const move of moves) {
    let score = 0;

    const key = comboKey(move);
    if (partitionKeys.has(key)) {
      score += 90;
    }

    const chop = isChopMove(move, tableCombo);
    if (chop) {
      score += 520;
    } else if (isBomb(move)) {
      // Using a bomb just to beat a non-bomb or same-tier without chop
      score -= 320;
    }

    // Penalize breaking protected bombs for ordinary moves
    if (
      !isBomb(move) &&
      move.cards.some((c) => partition.bombCardIds.has(c.id))
    ) {
      score -= 420;
    }

    // Penalize breaking straights or triples into singles/pairs
    if (move.type === 'SINGLE') {
      const c = move.cards[0];
      if (partition.straightCardIds.has(c.id)) score -= 95;
      if (partition.tripleCardIds.has(c.id)) score -= 85;
    } else if (move.type === 'PAIR') {
      if (
        move.cards.some(
          (c) =>
            partition.straightCardIds.has(c.id) ||
            partition.tripleCardIds.has(c.id),
        )
      ) {
        score -= 70;
      }
    }

    // Conserve 2s early unless blocking a low-card threat
    if (
      move.rank === 15 &&
      tableCombo.rank <= 11 &&
      minOppCards > 3 &&
      hand.length > 4
    ) {
      score -= 130;
    }

    // Urgent defense when opponent is down to <= 3 cards
    if (minOppCards <= 3) {
      score += 220 + move.rank * 6;
    } else {
      // Otherwise prefer saving high cards by picking lowest effective counter
      score += 40 - cardPower(move.highCard) * 0.6;
    }

    // Slight bonus for getting closer to winning
    if (hand.length - move.cards.length <= 2) {
      score += 120;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  if (bestMove && bestScore >= 0) {
    return bestMove.cards;
  }

  return null;
}
