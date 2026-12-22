export function PeekModal({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="card-face max-w-md rounded-2xl p-6">
        <h2 className="display text-4xl">Spymaster view</h2>
        <p className="mt-3 text-base leading-relaxed">
          This reveals the hidden key for the current board. Operatives should look away before you
          continue. In a live room you then stay spymaster until the next round.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button className="rounded-xl border-2 border-[var(--ink)] px-4 py-2 font-bold" onClick={onCancel}>
            Keep hidden
          </button>
          <button
            className="rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-4 py-2 font-bold text-white"
            onClick={onConfirm}
          >
            Reveal key
          </button>
        </div>
      </div>
    </div>
  );
}
