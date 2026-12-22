import { describe, expect, it } from "vitest";
import { BUILTIN_PACKS, parsePackJson, uniqueNormalizedWords, validatePack } from "../shared/packs";

describe("word packs", () => {
  it("ships four curated packs with at least 60 unique words", () => {
    expect(BUILTIN_PACKS).toHaveLength(4);
    for (const pack of BUILTIN_PACKS) {
      const unique = uniqueNormalizedWords(pack.words);
      expect(unique.length).toBeGreaterThanOrEqual(60);
      expect(unique.length).toBe(pack.words.length);
    }
  });

  it("rejects short or invalid custom packs", () => {
    expect(validatePack({ name: "Tiny", words: ["ONE", "TWO"] }).ok).toBe(false);
    expect(validatePack({ name: "", words: Array.from({ length: 25 }, (_, i) => `WORD${i}`) }).ok).toBe(false);
    const valid = validatePack({
      name: "Studio Pack",
      words: Array.from({ length: 25 }, (_, i) => `WORD${i}`),
    });
    expect(valid.ok).toBe(true);
    expect(valid.words).toHaveLength(25);
  });

  it("parses imported JSON and reports malformed files", () => {
    const ok = parsePackJson(
      JSON.stringify({
        name: "Imported",
        words: Array.from({ length: 30 }, (_, i) => `ITEM${i}`),
      }),
    );
    expect(ok.ok).toBe(true);
    expect(parsePackJson("{nope").ok).toBe(false);
  });
});
