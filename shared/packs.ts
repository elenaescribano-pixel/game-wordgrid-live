import type { WordPack } from "./types";
import { MIN_PACK_WORDS } from "./types";

export const BUILTIN_PACKS: WordPack[] = [
  {
    id: "classic-everyday",
    name: "Classic Everyday",
    description: "Household objects, places, and familiar actions.",
    builtin: true,
    words: [
      "ANCHOR", "APPLE", "APRON", "BASKET", "BEACON", "BENCH", "BLANKET", "BOTTLE",
      "BRIDGE", "BROOM", "BUCKET", "BUTTON", "CABIN", "CANDLE", "CANYON", "CARPET",
      "CASTLE", "CHAIR", "CHEST", "CHIMNEY", "CLOUD", "COIN", "COMB", "COMPASS",
      "COTTON", "CRADLE", "CROWN", "CURTAIN", "DESERT", "DOORKNOB", "DRUM", "ENGINE",
      "FENCE", "FLAG", "FOREST", "GARDEN", "GATE", "HAMMER", "HARBOR", "HELMET",
      "HONEY", "ISLAND", "JACKET", "KETTLE", "LADDER", "LANTERN", "LEMON", "MAPLE",
      "MARKET", "MIRROR", "NEEDLE", "OCEAN", "ORCHARD", "OVEN", "PADDLE", "PALACE",
      "PEBBLE", "PILLOW", "POCKET", "QUILT", "RIVER", "SADDLE", "SAIL", "SHELL",
      "SHOVEL", "SILVER", "SPICE", "STABLE", "STONE", "STREAM", "TEMPLE", "THIMBLE",
      "TOWER", "TUNNEL", "VALLEY", "WAGON", "WHISTLE", "WINDOW", "YARN", "ZEBRA",
    ],
  },
  {
    id: "tech-ai",
    name: "Tech & AI",
    description: "Computing, networks, and modern machine intelligence.",
    builtin: true,
    words: [
      "AGENT", "ALGORITHM", "ARRAY", "BACKUP", "BANDWIDTH", "BINARY", "BIT", "BOT",
      "BUFFER", "BYTE", "CACHE", "CHIP", "CIPHER", "CLIENT", "CLOUD", "CLUSTER",
      "COMPILER", "COOKIE", "CURSOR", "DATASET", "DEBUG", "DISK", "DOMAIN", "DRIVER",
      "EMBEDDING", "ENCRYPT", "FIBER", "FIREWALL", "FIRMWARE", "FRAME", "GATEWAY",
      "GRADIENT", "GRAPH", "HASH", "HOST", "INDEX", "INFERENCE", "KERNEL", "LATENCY",
      "LAYER", "LEDGER", "LOGIC", "LOOP", "MATRIX", "MEMORY", "MODEL", "MODEM",
      "MODULE", "NETWORK", "NEURON", "NODE", "PIXEL", "PORT", "PROMPT", "PROTOCOL",
      "PROXY", "QUERY", "QUEUE", "ROUTER", "SCHEMA", "SCRIPT", "SENSOR", "SERVER",
      "SIGNAL", "SOCKET", "STACK", "STREAM", "SWITCH", "TENSOR", "THREAD", "TOKEN",
      "TRAINING", "VECTOR", "WIDGET", "BAND", "CACHELINE", "RUNTIME", "SANDBOX",
      "TERMINAL", "UPLOAD", "VIRTUAL", "WEBHOOK", "DASHBOARD", "PIPELINE",
    ],
  },
  {
    id: "world-culture",
    name: "World & Culture",
    description: "Places, traditions, arts, and shared human landmarks.",
    builtin: true,
    words: [
      "ANTHEM", "ATLAS", "BAZAAR", "CARNIVAL", "CEREMONY", "CITADEL", "COAST", "COLUMN",
      "CONTINENT", "CORAL", "CRAFT", "DELTA", "DIALECT", "DYNASTY", "EMPIRE", "FABLE",
      "FESTIVAL", "FJORD", "FOLKLORE", "FORUM", "FRONTIER", "GALLERY", "GEYSER", "HERITAGE",
      "JUNGLE", "LAGOON", "LEGEND", "MONUMENT", "MOSAIC", "MUSEUM", "OASIS", "OPERA",
      "PAGODA", "PARADE", "PASSPORT", "PLAZA", "POETRY", "REEF", "RITUAL", "RUIN",
      "SAFARI", "SAVANNA", "SCROLL", "SHRINE", "SILK", "STATUE", "STEPPE", "THEATER",
      "TOTEM", "TREATY", "TUNDRA", "VILLAGE", "VOYAGE", "ARCHIVE", "BALLAD", "CANVAS",
      "CATHEDRAL", "CHRONICLE", "COSTUME", "DRAMA", "EMBASSY", "EPIC", "FRESCO", "HARBOR",
      "LANTERN", "MARKETPLACE", "MELODY", "NOMAD", "ORCHESTRA", "PILGRIM", "QUILL", "SAGA",
      "SONNET", "TAPESTRY", "TEMPLE", "TEXTILE", "TRAVELER", "VALLEY", "WEAVER", "ZITHER",
    ],
  },
  {
    id: "science-space",
    name: "Science & Space",
    description: "Matter, life, Earth systems, and the night sky.",
    builtin: true,
    words: [
      "ATOM", "AURORA", "COMET", "COSMOS", "CRATER", "CRYSTAL", "ECLIPSE", "ELECTRON",
      "ELEMENT", "ENERGY", "EQUATOR", "FOSSIL", "GALAXY", "GENOME", "GLACIER", "GRAVITY",
      "HELIUM", "HORIZON", "ION", "LASER", "LAVA", "LENS", "LIGHT", "MAGNET",
      "MARS", "METEOR", "MINERAL", "MOLECULE", "MOON", "NEBULA", "NEUTRON", "NUCLEUS",
      "ORBIT", "OXYGEN", "PHOTON", "PLANET", "PLASMA", "PRISM", "PULSAR", "QUARK",
      "QUASAR", "RADAR", "ROCKET", "SATELLITE", "SOLAR", "SPECTRUM", "STAR", "TELESCOPE",
      "TIDE", "VACUUM", "VENUS", "VOLCANO", "WAVE", "ZENITH", "ASTEROID", "BACTERIA",
      "CATALYST", "CLIMATE", "DENSITY", "ENZYME", "FRICTION", "HABITAT", "ISOTOPE", "MERCURY",
      "JUPITER", "KINETIC", "LUNAR", "MAGMA", "ORBITER", "PROTON", "REACTOR", "NITROGEN",
      "SATURN", "SEISMIC", "THERMAL", "ULTRAVIOLET", "VELOCITY", "WILDLIFE", "XENON", "ZYGOTE",
    ],
  },
];

/** Uppercase letters and digits, with the accented Latin letters the PDF fonts can also draw. */
export const WORD_CHARS = "A-Z0-9À-ÖØ-ÞŒŠŸŽ";
const WORD_PATTERN = new RegExp(`^[${WORD_CHARS}][${WORD_CHARS} '&-]*$`);

export function normalizeWord(word: string): string {
  return word.normalize("NFC").trim().replace(/\s+/g, " ").replace(/[‘’]/g, "'").toUpperCase();
}

/** MALASAÑA and MALASANA count as the same clue. */
export function foldAccents(word: string): string {
  return word.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function uniqueNormalizedWords(words: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of words) {
    const word = normalizeWord(raw);
    if (!word || seen.has(word)) continue;
    seen.add(word);
    result.push(word);
  }
  return result;
}

export interface PackValidation {
  ok: boolean;
  words: string[];
  errors: string[];
}

export function validatePack(input: { name?: string; words?: unknown }): PackValidation {
  const errors: string[] = [];
  const name = (input.name ?? "").trim();
  if (!name) errors.push("Pack name is required.");
  if (name.length > 48) errors.push("Pack name must be 48 characters or fewer.");

  if (!Array.isArray(input.words)) {
    errors.push("Words must be an array of strings.");
    return { ok: false, words: [], errors };
  }

  const rawWords = input.words.filter((item): item is string => typeof item === "string");
  if (rawWords.length !== input.words.length) {
    errors.push("Every word must be a string.");
  }

  const words = uniqueNormalizedWords(rawWords);
  if (words.length < MIN_PACK_WORDS) {
    errors.push(`A pack needs at least ${MIN_PACK_WORDS} unique words.`);
  }

  const tooLong = words.filter((word) => word.length > 24);
  if (tooLong.length > 0) {
    errors.push("Each word must be 24 characters or fewer.");
  }

  const invalid = words.filter((word) => !WORD_PATTERN.test(word));
  if (invalid.length > 0) {
    errors.push("Words may only contain letters, numbers, spaces, apostrophes, ampersands, and hyphens.");
  }

  return { ok: errors.length === 0, words, errors };
}

export function getBuiltinPack(id: string): WordPack | undefined {
  return BUILTIN_PACKS.find((pack) => pack.id === id);
}

export function parsePackJson(raw: string): PackValidation & { name: string; description: string } {
  try {
    const parsed = JSON.parse(raw) as { name?: string; description?: string; words?: unknown };
    const validation = validatePack(parsed);
    return {
      ...validation,
      name: (parsed.name ?? "").trim(),
      description: (parsed.description ?? "").trim(),
    };
  } catch {
    return {
      ok: false,
      words: [],
      errors: ["File is not valid JSON."],
      name: "",
      description: "",
    };
  }
}

export function serializePack(pack: Pick<WordPack, "name" | "description" | "words">): string {
  return `${JSON.stringify(
    {
      name: pack.name,
      description: pack.description,
      words: uniqueNormalizedWords(pack.words),
    },
    null,
    2,
  )}\n`;
}

// Deduplicate builtin packs at module load so accidental repeats never ship.
for (const pack of BUILTIN_PACKS) {
  pack.words = uniqueNormalizedWords(pack.words);
}
