import { describe, expect, it } from 'vitest';
import { canBeat, evaluateCombo } from './combinations';
import { GameEngine, TURN_DURATION_MS } from './gameEngine';
import { detectToiTrang, evaluateThoiPenalties } from './specialHands';
import type { Card, GameRules, Rank, SeatIndex, Suit } from './types';

function c(rank: Rank, suit: Suit): Card {
  return { id: `${rank}-${suit}`, rank, suit };
}

const TLMN: GameRules = { region: 'TLMN', tlmtSubRule: 'SAME_SUIT' };
const TLMT_SUIT: GameRules = { region: 'TLMT', tlmtSubRule: 'SAME_SUIT' };
const TLMT_COLOR: GameRules = { region: 'TLMT', tlmtSubRule: 'SAME_COLOR' };

describe('combinations & beating rules', () => {
  it('evaluates standard combinations and rejects 2 inside straights', () => {
    expect(evaluateCombo([c(3, 0)])?.type).toBe('SINGLE');
    expect(evaluateCombo([c(7, 1), c(7, 3)])?.type).toBe('PAIR');
    expect(evaluateCombo([c(9, 0), c(9, 1), c(9, 2)])?.type).toBe('TRIPLE');
    expect(evaluateCombo([c(10, 0), c(11, 2), c(12, 3)])?.type).toBe('STRAIGHT');
    expect(
      evaluateCombo([c(12, 0), c(13, 1), c(14, 2), c(15, 3)]),
    ).toBeNull();
    expect(
      evaluateCombo([c(8, 0), c(8, 1), c(8, 2), c(8, 3)])?.type,
    ).toBe('FOUR_OF_A_KIND');
    expect(
      evaluateCombo([
        c(5, 0),
        c(5, 1),
        c(6, 0),
        c(6, 2),
        c(7, 1),
        c(7, 3),
      ])?.type,
    ).toBe('THREE_CONSECUTIVE_PAIRS');
    expect(
      evaluateCombo([
        c(3, 0),
        c(3, 1),
        c(4, 0),
        c(4, 1),
        c(5, 0),
        c(5, 1),
        c(6, 0),
        c(6, 1),
      ])?.type,
    ).toBe('FOUR_CONSECUTIVE_PAIRS');
  });

  it('enforces TLMN chopping matrix and 4 đôi thông out-of-turn chop', () => {
    const twoHeart = evaluateCombo([c(15, 3)])!;
    const pairTwos = evaluateCombo([c(15, 0), c(15, 3)])!;
    const threePairs = evaluateCombo([
      c(4, 0),
      c(4, 1),
      c(5, 0),
      c(5, 1),
      c(6, 0),
      c(6, 1),
    ])!;
    const quadSevens = evaluateCombo([c(7, 0), c(7, 1), c(7, 2), c(7, 3)])!;
    const fourPairs = evaluateCombo([
      c(8, 0),
      c(8, 1),
      c(9, 0),
      c(9, 1),
      c(10, 0),
      c(10, 1),
      c(11, 0),
      c(11, 1),
    ])!;

    expect(canBeat(threePairs, twoHeart, TLMN)).toBe(true);
    expect(canBeat(threePairs, pairTwos, TLMN)).toBe(false);
    expect(canBeat(quadSevens, pairTwos, TLMN)).toBe(true);
    expect(canBeat(quadSevens, threePairs, TLMN)).toBe(true);
    expect(canBeat(fourPairs, quadSevens, TLMN)).toBe(true);

    // Out-of-turn chop
    expect(canBeat(fourPairs, twoHeart, TLMN, { isOutOfTurn: true })).toBe(true);
    expect(canBeat(quadSevens, twoHeart, TLMN, { isOutOfTurn: true })).toBe(
      false,
    );
    // TLMT prohibits out-of-turn chop
    expect(
      canBeat(fourPairs, twoHeart, TLMT_SUIT, { isOutOfTurn: true }),
    ).toBe(false);
  });

  it('enforces TLMT Đồng Chất and Đồng Màu rules', () => {
    const fiveSpade = evaluateCombo([c(5, 0)])!;
    const sixSpade = evaluateCombo([c(6, 0)])!;
    const sixClub = evaluateCombo([c(6, 1)])!;
    const sixHeart = evaluateCombo([c(6, 3)])!;
    const twoSpade = evaluateCombo([c(15, 0)])!;

    // Đồng chất
    expect(canBeat(sixSpade, fiveSpade, TLMT_SUIT)).toBe(true);
    expect(canBeat(sixClub, fiveSpade, TLMT_SUIT)).toBe(false);
    expect(canBeat(sixHeart, fiveSpade, TLMT_SUIT)).toBe(false);
    expect(canBeat(twoSpade, evaluateCombo([c(14, 3)])!, TLMT_SUIT)).toBe(true);

    // Đồng màu
    expect(canBeat(sixClub, fiveSpade, TLMT_COLOR)).toBe(true);
    expect(canBeat(sixHeart, fiveSpade, TLMT_COLOR)).toBe(false);

    // Pairs in TLMT
    const pairSpadeClub = evaluateCombo([c(5, 0), c(5, 1)])!;
    const pairSpadeClub6 = evaluateCombo([c(6, 0), c(6, 1)])!;
    const pairSpadeDiamond6 = evaluateCombo([c(6, 0), c(6, 2)])!;
    expect(canBeat(pairSpadeClub6, pairSpadeClub, TLMT_SUIT)).toBe(true);
    expect(canBeat(pairSpadeDiamond6, pairSpadeClub, TLMT_SUIT)).toBe(false);
    expect(canBeat(pairSpadeDiamond6, pairSpadeClub, TLMT_COLOR)).toBe(false);
    expect(canBeat(pairSpadeClub6, pairSpadeClub, TLMT_COLOR)).toBe(true);
  });
});

describe('specialHands: Tới Trắng & Thối penalties', () => {
  it('detects all 5 Tới Trắng patterns', () => {
    // 1. Sảnh Rồng
    const dragon: Card[] = [
      c(3, 0),
      c(4, 1),
      c(5, 2),
      c(6, 3),
      c(7, 0),
      c(8, 1),
      c(9, 2),
      c(10, 3),
      c(11, 0),
      c(12, 1),
      c(13, 2),
      c(14, 3),
      c(3, 1),
    ];
    expect(detectToiTrang(dragon, TLMN)?.type).toBe('DRAGON_STRAIGHT');

    // 2. Tứ Quý 2
    const fourTwos: Card[] = [
      c(15, 0),
      c(15, 1),
      c(15, 2),
      c(15, 3),
      c(3, 0),
      c(4, 1),
      c(6, 2),
      c(8, 3),
      c(9, 0),
      c(11, 1),
      c(12, 2),
      c(13, 3),
      c(14, 0),
    ];
    expect(detectToiTrang(fourTwos, TLMN)?.type).toBe('FOUR_TWOS');

    // 3. 5 Đôi Thông
    const fiveConsecPairs: Card[] = [
      c(3, 0),
      c(3, 1),
      c(4, 0),
      c(4, 1),
      c(5, 0),
      c(5, 1),
      c(6, 0),
      c(6, 1),
      c(7, 0),
      c(7, 1),
      c(9, 0),
      c(11, 2),
      c(14, 3),
    ];
    expect(detectToiTrang(fiveConsecPairs, TLMN)?.type).toBe(
      'FIVE_CONSECUTIVE_PAIRS',
    );

    // 4. 6 Đôi
    const sixPairs: Card[] = [
      c(3, 0),
      c(3, 1),
      c(5, 0),
      c(5, 1),
      c(7, 0),
      c(7, 1),
      c(9, 0),
      c(9, 1),
      c(11, 0),
      c(11, 1),
      c(13, 0),
      c(13, 1),
      c(14, 2),
    ];
    expect(detectToiTrang(sixPairs, TLMN)?.type).toBe('SIX_PAIRS');

    // 5. 4 Sám Cô
    const fourTriples: Card[] = [
      c(3, 0),
      c(3, 1),
      c(3, 2),
      c(5, 0),
      c(5, 1),
      c(5, 2),
      c(8, 0),
      c(8, 1),
      c(8, 2),
      c(12, 0),
      c(12, 1),
      c(12, 2),
      c(14, 3),
    ];
    expect(detectToiTrang(fourTriples, TLMN)?.type).toBe('FOUR_TRIPLES');
  });

  it('evaluates Thối penalties without double counting', () => {
    const hand = [
      c(7, 0),
      c(7, 1),
      c(7, 2),
      c(7, 3),
      c(15, 0),
      c(15, 3),
    ];
    const penalties = evaluateThoiPenalties(hand);
    const total = penalties.reduce((s, p) => s + p.points, 0);
    // Tứ quý (-8) + Heo đen (-3) + Heo đỏ (-6) = -17
    expect(total).toBe(-17);
    expect(penalties).toHaveLength(3);
  });
});

describe('GameEngine rules, sanitization, and Cóng', () => {
  it('enforces 3♠ opening in Round 1 and never leaks opponent hands during PLAYING', () => {
    const engine = new GameEngine('ABCD', 'host-1', 'Host', 'dragon');
    const res = engine.startRound(1000);
    expect(res.ok).toBe(true);

    if (engine.phase === 'PLAYING') {
      const s0 = engine.getSanitizedStateForPlayer(0);
      expect(s0.myHand).toHaveLength(13);
      for (const seat of s0.seats) {
        expect(seat.revealedHand).toBeUndefined();
      }

      const startSeat = engine.currentTurnSeat!;
      const starterHand = engine.seats[startSeat].hand;
      const nonThreeSpade = starterHand.find((x) => x.id !== '3-0')!;
      const badPlay = engine.playCards(startSeat, [nonThreeSpade.id], 1200);
      expect(badPlay.ok).toBe(false);

      const goodPlay = engine.playCards(startSeat, ['3-0'], 1300);
      expect(goodPlay.ok).toBe(true);
    }
  });

  it('handles out-of-turn 4 Đôi Thông chop after passing in TLMN and Hưởng cái', () => {
    const engine = new GameEngine('WXYZ', 'host-1', 'Host', 'dragon');
    engine.setRules(TLMN);
    engine.roundNumber = 1;
    engine.phase = 'PLAYING';
    engine.currentTurnSeat = 0;

    // Seat 0 plays 2♥; Seat 1 passes; Seat 2 has 4 Đôi thông and chops out of turn!
    engine.seats[0].hand = [c(15, 3), c(4, 0)];
    engine.seats[1].hand = [c(5, 0), c(6, 0)];
    engine.seats[2].hand = [
      c(6, 1),
      c(6, 2),
      c(7, 1),
      c(7, 2),
      c(8, 1),
      c(8, 2),
      c(9, 1),
      c(9, 2),
      c(10, 0),
    ];
    engine.seats[3].hand = [c(11, 0), c(12, 0)];

    expect(engine.playCards(0, ['15-3'], 1000).ok).toBe(true);
    expect(engine.currentTurnSeat).toBe(1);
    expect(engine.passTurn(1, 1100).ok).toBe(true);

    // Seat 2 passed earlier or is not current turn (turn is Seat 2 or 3); force Seat 2 to pass then chop out of turn!
    expect(engine.passTurn(2, 1200).ok).toBe(true);
    expect(engine.currentTurnSeat).toBe(3);

    const chopIds = [
      '6-1',
      '6-2',
      '7-1',
      '7-2',
      '8-1',
      '8-2',
      '9-1',
      '9-2',
    ];
    const chopRes = engine.playCards(2, chopIds, 1300);
    expect(chopRes.ok).toBe(true);
    expect(chopRes.isChop).toBe(true);
    expect(engine.lastBanner?.kind).toBe('CHOP');
    expect(engine.chopLog[0].points).toBe(6);

    // Seat 3 passes -> Seat 0 (already didn't pass) -> Seat 0 passes -> Seat 2 leads!
    expect(engine.passTurn(3, 1400).ok).toBe(true);
    expect(engine.passTurn(0, 1500).ok).toBe(true);
    expect(engine.currentTurnSeat).toBe(2);
    expect(engine.tableCombo).toBeNull();
  });

  it('enforces TLMT Cóng / Cháy when 1st place finishes with an opponent having 0 cards played', () => {
    const engine = new GameEngine('MNOP', 'host-1', 'Host', 'dragon');
    engine.setRules(TLMT_SUIT);
    engine.roundNumber = 1;
    engine.phase = 'PLAYING';
    engine.currentTurnSeat = 0;

    engine.seats[0].hand = [c(14, 0)];
    engine.seats[1].hand = [c(4, 0), c(5, 0)];
    engine.seats[2].hand = [c(6, 0), c(7, 0)];
    engine.seats[3].hand = [c(8, 0), c(9, 0)];

    // Seat 0 plays last card immediately -> Seats 1, 2, 3 all have cardsPlayedCount === 0 -> all Conged -> round ends!
    const res = engine.playCards(0, ['14-0'], 1000);
    expect(res.ok).toBe(true);
    expect(res.roundEnded).toBe(true);
    expect(engine.phase).toBe('ROUND_END');
    expect(engine.lastBanner?.kind).toBe('CONG');
    expect(engine.roundResults?.filter((r) => r.isConged)).toHaveLength(3);
  });

  it('triggers Hưởng cái when finished winner holds the trick and remaining players pass', () => {
    const engine = new GameEngine('HUON', 'host-1', 'Host', 'dragon');
    engine.setRules(TLMN);
    engine.roundNumber = 1;
    engine.phase = 'PLAYING';
    engine.currentTurnSeat = 0;

    engine.seats[0].hand = [c(15, 3)]; // Seat 0 finishes by playing 2♥
    engine.seats[1].hand = [c(4, 0), c(5, 0)];
    engine.seats[2].hand = [c(6, 0), c(7, 0)];
    engine.seats[3].hand = [c(8, 0), c(9, 0)];

    expect(engine.playCards(0, ['15-3'], 1000).ok).toBe(true);
    expect(engine.phase).toBe('PLAYING');
    expect(engine.currentTurnSeat).toBe(1);
    expect(engine.passTurn(1, 1100).ok).toBe(true);
    expect(engine.passTurn(2, 1200).ok).toBe(true);
    expect(engine.passTurn(3, 1300).ok).toBe(true);

    // Seat 1 is next active after finished Seat 0 -> Seat 1 inherits the lead ("Hưởng cái")
    expect(engine.tableCombo).toBeNull();
    expect(engine.currentTurnSeat as SeatIndex).toBe(1);
  });

  it('tracks last 8 moves in tablePlayHistory, chop victimSeat, and playedTwos', () => {
    const engine = new GameEngine('HIST', 'host-1', 'Host', 'dragon');
    engine.setRules(TLMN);
    engine.roundNumber = 1;
    engine.phase = 'PLAYING';
    engine.currentTurnSeat = 0;

    engine.seats[0].hand = [c(3, 0), c(7, 0), c(11, 0), c(15, 0), c(4, 1)];
    engine.seats[1].hand = [c(4, 0), c(8, 0), c(12, 0), c(15, 3), c(5, 1)];
    engine.seats[2].hand = [
      c(5, 0),
      c(9, 0),
      c(13, 0),
      c(6, 1),
      c(6, 2),
      c(7, 1),
      c(7, 2),
      c(8, 1),
      c(8, 2),
    ];
    engine.seats[3].hand = [c(6, 0), c(10, 0), c(14, 0), c(9, 1)];

    // 10 plays across tricks to verify slice(-7) retains 8 entries and records 2s + chop victim
    expect(engine.playCards(0, ['3-0'], 1000).ok).toBe(true);
    expect(engine.playCards(1, ['4-0'], 1100).ok).toBe(true);
    expect(engine.playCards(2, ['5-0'], 1200).ok).toBe(true);
    expect(engine.playCards(3, ['6-0'], 1300).ok).toBe(true);
    expect(engine.playCards(0, ['7-0'], 1400).ok).toBe(true);
    expect(engine.playCards(1, ['8-0'], 1500).ok).toBe(true);
    expect(engine.playCards(2, ['9-0'], 1600).ok).toBe(true);
    expect(engine.playCards(3, ['10-0'], 1700).ok).toBe(true);
    expect(engine.playCards(0, ['15-0'], 1800).ok).toBe(true); // 2♠
    expect(engine.playCards(1, ['15-3'], 1900).ok).toBe(true); // 2♥
    expect(
      engine.playCards(2, ['6-1', '6-2', '7-1', '7-2', '8-1', '8-2'], 2000).ok,
    ).toBe(true); // 3 Đôi thông chops 2♥ played by seat 1

    const state = engine.getSanitizedStateForPlayer(0);
    expect(state.tablePlayHistory).toHaveLength(8);
    expect(state.playedTwos.map((x) => x.id)).toEqual(['15-0', '15-3']);
    const last = state.tablePlayHistory[state.tablePlayHistory.length - 1];
    expect(last.isChop).toBe(true);
    expect(last.victimSeat).toBe(1);
  });

  it('continues 4-player play until 3 players finish and outputs Nhất - Nhì - Ba - Tư', () => {
    const engine = new GameEngine('RANK', 'host-1', 'Host', 'dragon');
    engine.setRules(TLMN);
    engine.roundNumber = 1;
    engine.phase = 'PLAYING';
    engine.currentTurnSeat = 0;

    engine.seats[0].hand = [c(3, 0)];
    engine.seats[1].hand = [c(4, 0), c(8, 0)];
    engine.seats[2].hand = [c(5, 0), c(9, 0)];
    engine.seats[3].hand = [c(6, 0), c(10, 0), c(11, 0)];

    // Seat 0 finishes 1st (Nhất) -> round continues!
    const p1 = engine.playCards(0, ['3-0'], 1000);
    expect(p1.ok).toBe(true);
    expect(p1.roundEnded).toBe(false);
    expect(engine.phase).toBe('PLAYING');
    expect(engine.seats[0].finishRank).toBe(1);
    expect(engine.seats[0].lastAction).toBe('Về Nhất!');

    // Trick continues: Seat 1 -> 4♠, Seat 2 -> 5♠, Seat 3 -> 6♠
    expect(engine.playCards(1, ['4-0'], 1100).ok).toBe(true);
    expect(engine.playCards(2, ['5-0'], 1200).ok).toBe(true);
    expect(engine.playCards(3, ['6-0'], 1300).ok).toBe(true);

    // Seat 1 finishes 2nd (Nhì) -> round still continues!
    const p2 = engine.playCards(1, ['8-0'], 1400);
    expect(p2.ok).toBe(true);
    expect(p2.roundEnded).toBe(false);
    expect(engine.phase).toBe('PLAYING');
    expect(engine.seats[1].finishRank).toBe(2);
    expect(engine.seats[1].lastAction).toBe('Về Nhì');

    // Seat 2 finishes 3rd (Ba) -> Seat 3 automatically becomes 4th (Tư) and round ends!
    const p3 = engine.playCards(2, ['9-0'], 1500);
    expect(p3.ok).toBe(true);
    expect(p3.roundEnded).toBe(true);
    expect(engine.phase).toBe('ROUND_END');
    expect(engine.seats[2].finishRank).toBe(3);
    expect(engine.seats[3].finishRank).toBe(4);
    expect(engine.roundResults?.map((r) => r.placementLabel)).toEqual([
      'Nhất',
      'Nhì',
      'Ba',
      'Tư',
    ]);
  });

  it('uses 30s turn timer and plays only the single lowest card on lead timeout or passes on follow timeout', () => {
    expect(TURN_DURATION_MS).toBe(30_000);

    const engine = new GameEngine('TMOT', 'host-1', 'Host', 'dragon');
    engine.setRules(TLMN);
    engine.roundNumber = 1;
    engine.phase = 'PLAYING';
    engine.currentTurnSeat = 0;

    // Seat 0 holds a 3-card straight + pair + single; lead timeout must play only the single lowest card (4♠)
    engine.seats[0].hand = [c(4, 0), c(4, 3), c(5, 1), c(6, 2), c(9, 0)];
    engine.seats[1].hand = [c(7, 0), c(10, 0)];
    engine.seats[2].hand = [c(8, 0), c(11, 0)];
    engine.seats[3].hand = [c(12, 0), c(13, 0)];

    const leadTimeout = engine.handleTurnTimeout(1000);
    expect(leadTimeout.ok).toBe(true);
    expect(engine.seats[0].hand.map((x) => x.id)).toEqual([
      '4-3',
      '5-1',
      '6-2',
      '9-0',
    ]);
    expect(engine.tableCombo?.type).toBe('SINGLE');
    expect(engine.tableCombo?.cards.map((x) => x.id)).toEqual(['4-0']);
    expect(engine.currentTurnSeat).toBe(1);

    // Follow timeout on Seat 1 must pass rather than playing cards
    const followTimeout = engine.handleTurnTimeout(2000);
    expect(followTimeout.ok).toBe(true);
    expect(engine.seats[1].hasPassed).toBe(true);
    expect(engine.seats[1].hand).toHaveLength(2);
    expect(engine.currentTurnSeat).toBe(2);
  });
});
