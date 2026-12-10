import type { Card, Rank, Suit } from './types';

export const ALL_RANKS: readonly Rank[] = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
];

export const ALL_SUITS: readonly Suit[] = [0, 1, 2, 3];

export function cardPower(card: Card): number {
  return card.rank * 4 + card.suit;
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 2 || suit === 3;
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const rank of ALL_RANKS) {
    for (const suit of ALL_SUITS) {
      deck.push({
        id: `${rank}-${suit}`,
        rank,
        suit,
      });
    }
  }
  return deck;
}

export function shuffleDeck(cards: readonly Card[]): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy;
}

export function sortCards(cards: readonly Card[], mode: 'rank' | 'suit' = 'rank'): Card[] {
  return [...cards].sort((a, b) => {
    if (mode === 'rank') {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.suit - b.suit;
    }
    if (a.suit !== b.suit) return a.suit - b.suit;
    return a.rank - b.rank;
  });
}

export function rankLabel(rank: Rank): string {
  switch (rank) {
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    case 14:
      return 'A';
    case 15:
      return '2';
    default:
      return String(rank);
  }
}

export function suitSymbol(suit: Suit): string {
  switch (suit) {
    case 0:
      return '♠';
    case 1:
      return '♣';
    case 2:
      return '♦';
    case 3:
      return '♥';
  }
}

export function formatCard(card: Card): string {
  return `${rankLabel(card.rank)}${suitSymbol(card.suit)}`;
}
