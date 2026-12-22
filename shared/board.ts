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

export function generateBoard(
  roomCode: string,
  round: number,
  packId: string,
  packWords: string[],
): GeneratedBoard {
  const words = uniqueNormalizedWords(packWords);
  if (words.length < BOARD_SIZE) {
    throw new Error(`Need at least ${BOARD_SIZE} unique words to deal a board.`);
  }

  const seed = seedFromRoom(roomCode, round, packId, words);
  const random = mulberry32(seed);
  const dealt = shuffleInPlace([...words], random).slice(0, BOARD_SIZE);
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
