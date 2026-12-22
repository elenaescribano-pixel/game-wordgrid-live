import type { Card, CardKind, Role } from "@shared/types";

const KIND_LABEL: Record<Exclude<CardKind, never> | "hidden", string> = {
  red: "Red",
  blue: "Blue",
  neutral: "Neutral",
  hazard: "Hazard",
  hidden: "Hidden",
};

function symbolFor(kind: Card["kind"]): string {
  if (kind === "red") return "●";
  if (kind === "blue") return "▲";
  if (kind === "neutral") return "■";
  if (kind === "hazard") return "✕";
  return "";
}

function faceClass(card: Card, showKey: boolean): string {
  const kind = card.revealed || showKey ? card.kind : "hidden";
  return `kind-${kind}`;
}

export function Board({
  cards,
  role,
  peek,
  canGuess,
  onReveal,
}: {
  cards: Card[];
  role: Role;
  peek: boolean;
  canGuess: boolean;
  onReveal: (index: number) => void;
}) {
  const showKey = role === "spymaster" && peek;

  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
      {cards.map((card) => {
        const visibleKind = card.revealed || showKey ? card.kind : "hidden";
        const disabled = card.revealed || !canGuess;
        return (
          <button
            key={card.index}
            type="button"
            disabled={disabled}
            onClick={() => onReveal(card.index)}
            className={`card-face min-h-16 rounded-xl px-1 py-2 text-center last:col-span-3 sm:min-h-20 sm:px-2 sm:py-3 sm:last:col-span-1 transition ${faceClass(
              card,
              showKey,
            )} ${disabled ? "cursor-default" : "hover:-translate-y-0.5"} ${
              card.revealed ? "opacity-90" : ""
            }`}
          >
            <div
              className={`display leading-none break-words sm:text-2xl ${
                card.word.length > 10 ? "text-base" : "text-xl"
              }`}
            >
              {card.word}
            </div>
            {visibleKind !== "hidden" && (
              <div className="mt-1 text-xs font-bold uppercase tracking-wide sm:mt-2">
                {symbolFor(visibleKind)} {KIND_LABEL[visibleKind]}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
