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
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
      {cards.map((card) => {
        const visibleKind = card.revealed || showKey ? card.kind : "hidden";
        const disabled = card.revealed || !canGuess;
        return (
          <button
            key={card.index}
            type="button"
            disabled={disabled}
            onClick={() => onReveal(card.index)}
            className={`card-face min-h-20 rounded-xl px-2 py-3 text-center transition ${faceClass(
              card,
              showKey,
            )} ${disabled ? "cursor-default" : "hover:-translate-y-0.5"} ${
              card.revealed ? "opacity-90" : ""
            }`}
          >
            <div className="display text-xl leading-none sm:text-2xl">{card.word}</div>
            {visibleKind !== "hidden" && (
              <div className="mt-2 text-xs font-bold uppercase tracking-wide">
                {symbolFor(visibleKind)} {KIND_LABEL[visibleKind]}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
