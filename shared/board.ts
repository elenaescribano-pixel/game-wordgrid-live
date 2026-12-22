import { mulberry32, seedFromRoom, shuffleInPlace } from "./rng";
import type { Card, CardKind, Team } from "./types";
import {
  BOARD_SIZE,
  HAZARD_CARDS,
  NEUTRAL_CARDS,
  SECOND_TEAM_CARDS,
  STARTING_TEAM_CARDS,
} from "./types";
import { uniqueNormalizedWords } from "./packs";

export interface GeneratedBoard {
  cards: Card[];
  startingTeam: Team;
  seed: number;
}

/**
 * Deals words from a shuffled deck, so no word comes back until the pack runs out.
 * When the deck is reshuffled, the words of the last board go to the bottom.
 */
export function dealWords(roomCode: string, round: number, packId: string, words: string[]): string[] {
  const boardsPerDeck = Math.floor(words.length / BOARD_SIZE);
  const deckIndex = Math.floor((round - 1) / boardsPerDeck);
  const start = ((round - 1) % boardsPerDeck) * BOARD_SIZE;
  let deck: string[] = [];
  for (let i = 0; i <= deckIndex; i += 1) {
    const lastBoard = new Set(deck.slice((boardsPerDeck - 1) * BOARD_SIZE, boardsPerDeck * BOARD_SIZE));
    const shuffled = shuffleInPlace([...words], mulberry32(seedFromRoom(roomCode, i, packId, words)));
    deck = [
      ...shuffled.filter((word) => !lastBoard.has(word)),
      ...shuffled.filter((word) => lastBoard.has(word)),
    ];
  }
  return deck.slice(start, start + BOARD_SIZE);
}

/**
 * Words are deterministic. The key is too by default, which is what local play needs.
 * The live server passes its own `keyRandom`, because a key derived from the public
 * room code could be recomputed by any player.
 */
export function generateBoard(
  roomCode: string,
  round: number,
  packId: string,
  packWords: string[],
  keyRandom?: () => number,
): GeneratedBoard {
  const words = uniqueNormalizedWords(packWords);
  if (words.length < BOARD_SIZE) {
    throw new Error(`Need at least ${BOARD_SIZE} unique words to deal a board.`);
  }

  const seed = seedFromRoom(roomCode, round, packId, words);
  const random = keyRandom ?? mulberry32(seed);
  const dealt = dealWords(roomCode, round, packId, words);
  const startingTeam: Team = random() < 0.5 ? "red" : "blue";
  const secondTeam: Team = startingTeam === "red" ? "blue" : "red";

  const kinds: CardKind[] = [
    ...Array.from({ length: STARTING_TEAM_CARDS }, () => startingTeam),
    ...Array.from({ length: SECOND_TEAM_CARDS }, () => secondTeam),
    ...Array.from({ length: NEUTRAL_CARDS }, () => "neutral" as const),
    ...Array.from({ length: HAZARD_CARDS }, () => "hazard" as const),
  ];
  shuffleInPlace(kinds, random);

  const cards: Card[] = dealt.map((word, index) => ({
    index,
    word,
    kind: kinds[index]!,
    revealed: false,
  }));

  return { cards, startingTeam, seed };
}

export function countKinds(cards: Card[]): Record<CardKind, number> {
  const counts: Record<CardKind, number> = { red: 0, blue: 0, neutral: 0, hazard: 0 };
  for (const card of cards) {
    if (card.kind === "hidden") continue;
    counts[card.kind] += 1;
  }
  return counts;
}

export function remainingForTeam(cards: Card[], team: Team): number {
  return cards.filter((card) => card.kind === team && !card.revealed).length;
}
