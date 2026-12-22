import { BUILTIN_PACKS, uniqueNormalizedWords, validatePack } from "@shared/packs";
import type { WordPack } from "@shared/types";

const PACKS_KEY = "wordgrid.customPacks";
const NAME_KEY = "wordgrid.playerName";
const SELECTED_PACK_KEY = "wordgrid.selectedPack";

export function loadPlayerName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function savePlayerName(name: string): void {
  localStorage.setItem(NAME_KEY, name.trim().slice(0, 24));
}

export function loadCustomPacks(): WordPack[] {
  try {
    const raw = localStorage.getItem(PACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WordPack[];
    if (!Array.isArray(parsed)) return [];
    const packs: WordPack[] = [];
    for (const pack of parsed) {
      const validation = validatePack(pack);
      if (!validation.ok) continue;
      packs.push({
        id: pack.id || `custom-${crypto.randomUUID()}`,
        name: pack.name.trim(),
        description: pack.description?.trim() || "Custom word pack",
        words: validation.words,
        builtin: false,
      });
    }
    return packs;
  } catch {
    return [];
  }
}

export function saveCustomPacks(packs: WordPack[]): void {
  localStorage.setItem(PACKS_KEY, JSON.stringify(packs));
}

export function allPacks(): WordPack[] {
  return [...BUILTIN_PACKS, ...loadCustomPacks()];
}

export function loadSelectedPackId(): string {
  return localStorage.getItem(SELECTED_PACK_KEY) ?? BUILTIN_PACKS[0]!.id;
}

export function saveSelectedPackId(id: string): void {
  localStorage.setItem(SELECTED_PACK_KEY, id);
}

export function findPack(id: string): WordPack {
  return allPacks().find((pack) => pack.id === id) ?? BUILTIN_PACKS[0]!;
}

export function upsertCustomPack(pack: WordPack): WordPack[] {
  const packs = loadCustomPacks();
  const next = {
    ...pack,
    words: uniqueNormalizedWords(pack.words),
    builtin: false,
  };
  const index = packs.findIndex((item) => item.id === pack.id);
  if (index >= 0) packs[index] = next;
  else packs.push(next);
  saveCustomPacks(packs);
  return packs;
}

export function deleteCustomPack(id: string): WordPack[] {
  const packs = loadCustomPacks().filter((pack) => pack.id !== id);
  saveCustomPacks(packs);
  return packs;
}
