import { describe, expect, it } from 'vitest';
import { evaluateCombo } from '../engine/combinations';
import { GameEngine } from '../engine/gameEngine';
import type { Card, GameRules, Rank, Suit } from '../engine/types';
import { chooseBotMove } from './botEngine';

function c(rank: Rank, suit: Suit): Card {
  return { id: `${rank}-${suit}`, rank, suit };
}

const TLMN: GameRules = { region: 'TLMN', tlmtSubRule: 'SAME_SUIT' };
const TLMT_SUIT: GameRules = { region: 'TLMT', tlmtSubRule: 'SAME_SUIT' };
const TLMT_COLOR: GameRules = { region: 'TLMT', tlmtSubRule: 'SAME_COLOR' };

describe('AI Bot decision quality', () => {
  it('preserves Tứ Quý and conserves 2s early against low singles', () => {
    const hand = [
      c(7, 0),
      c(7, 1),
      c(7, 2),
      c(7, 3),
      c(15, 3),
      c(3, 0),
      c(5, 1),
      c(8, 2),
      c(10, 3),
    ];
    const tableFourSpade = evaluateCombo([c(4, 0)])!;

    // Plays 5♣ (natural single) instead of breaking 7s or wasting 2♥
    const move = chooseBotMove(hand, tableFourSpade, TLMN, {
      mustIncludeCardId: null,
      opponentCardCounts: [12, 11, 13],
      nextOpponentCardCount: 12,
    });
    expect(move).not.toBeNull();
    expect(move!).toHaveLength(1);
    expect(move![0].rank).toBe(5);
  });

  it('chops 2♥ with 3 Đôi thông instead of passing', () => {
    const hand = [
      c(4, 0),
      c(4, 1),
      c(5, 0),
      c(5, 1),
      c(6, 0),
      c(6, 1),
      c(9, 2),
      c(11, 3),
    ];
    const tableTwoHeart = evaluateCombo([c(15, 3)])!;
    const move = chooseBotMove(hand, tableTwoHeart, TLMN, {
      mustIncludeCardId: null,
      opponentCardCounts: [7, 8, 9],
      nextOpponentCardCount: 7,
    });
    expect(move).not.toBeNull();
    expect(move!).toHaveLength(6);
  });

  it('avoids feeding low singles when an opponent has 1 card left', () => {
    const hand = [
      c(3, 0),
      c(5, 0),
      c(5, 1),
      c(8, 2),
      c(14, 3),
    ];
    const move = chooseBotMove(hand, null, TLMN, {
      mustIncludeCardId: null,
      opponentCardCounts: [1, 6, 8],
      nextOpponentCardCount: 1,
    });
    expect(move).not.toBeNull();
    // Should lead pair of 5s rather than feeding 3♠
    expect(move!.length).toBe(2);
  });
});

describe('Automated 4-bot match stress simulation', () => {
  function runSimulation(rules: GameRules, rounds: number) {
    const engine = new GameEngine('SIM1', 'bot-0', 'Bot 0', 'dragon');
    engine.seats[0].slotType = 'BOT';
    engine.setRules(rules);

    for (let r = 0; r < rounds; r++) {
      const startRes = engine.startRound(1000);
      expect(startRes.ok).toBe(true);

      let safetySteps = 0;
      while (engine.phase === 'PLAYING' && safetySteps < 400) {
        safetySteps += 1;
        const turnSeat = engine.currentTurnSeat;
        expect(turnSeat).not.toBeNull();
        const seat = engine.seats[turnSeat!];
        const move = chooseBotMove(seat.hand, engine.tableCombo, engine.rules, {
          mustIncludeCardId: engine.mustIncludeCardId,
          opponentCardCounts: engine.seats
            .filter(
              (o) =>
                o.seatIndex !== turnSeat &&
                o.finishRank === null &&
                !o.isConged,
            )
            .map((o) => o.hand.length),
          nextOpponentCardCount: engine.seats[((turnSeat! + 1) % 4) as 0 | 1 | 2 | 3].hand.length,
        });

        if (move && move.length > 0) {
          const playRes = engine.playCards(
            turnSeat!,
            move.map((x) => x.id),
            1000 + safetySteps * 100,
          );
          expect(playRes.ok).toBe(true);
        } else {
          const passRes = engine.passTurn(turnSeat!, 1000 + safetySteps * 100);
          expect(passRes.ok).toBe(true);
        }
      }

      expect(engine.phase).toBe('ROUND_END');
      expect(engine.roundResults).not.toBeNull();
      expect(engine.roundResults!.length).toBe(4);
    }
  }

  it('completes 5 full rounds in TLMN without deadlocks', () => {
    runSimulation(TLMN, 5);
  });

  it('completes 5 full rounds in TLMT (Đồng Chất) without deadlocks', () => {
    runSimulation(TLMT_SUIT, 5);
  });

  it('completes 5 full rounds in TLMT (Đồng Màu) without deadlocks', () => {
    runSimulation(TLMT_COLOR, 5);
  });
});
