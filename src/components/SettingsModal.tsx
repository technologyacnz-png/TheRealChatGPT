import { useEffect, useState } from "react";
import { ExternalLink, Eye, EyeOff, KeyRound, Trash2, X, Zap } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  apiKey: string;
  onSaveKey: (key: string) => void;
  onClearAll: () => void;
  modelsCount: number;
}

export default function SettingsModal({
  open,
  onClose,
  apiKey,
  onSaveKey,
  onClearAll,
  modelsCount,
}: Props) {
  const [draft, setDraft] = useState(apiKey);
  const [reveal, setReveal] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(apiKey);
      setConfirming(false);
      setReveal(false);
      setClosing(false);
    }
  }, [open, apiKey]);

  const close = () => {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      onClose();
    }, 170);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4 ${
        open ? "" : "hidden"
      }`}
    >
      <div
        className={`absolute inset-0 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ease-smooth ${
          open && !closing ? "opacity-100" : "opacity-0"
        } ${open ? "pointer-events-auto" : ""}`}
        onClick={close}
      />
      <div
        className={`relative w-[500px] max-w-full overflow-hidden rounded-2xl border border-white/10 bg-ink-800 shadow-2xl transition-all duration-200 ease-smooth ${
          open && !closing
            ? "anim-popin translate-y-0 scale-100 opacity-100"
            : "translate-y-3 scale-95 opacity-0"
        } ${open ? "pointer-events-auto" : ""}`}
      >
        <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
          <h2 className="text-[15px] font-semibold">Settings</h2>
          <button
            onClick={close}
            className="rounded-lg p-1.5 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <label className="mb-2 flex items-center gap-2 text-sm font-medium text-ink-100">
              <KeyRound size={14} className="text-link" /> Groq API key
            </label>
            <div className="flex items-center gap-2 rounded-xl bg-ink-900 px-3 py-2 ring-1 ring-white/10 focus-within:ring-link/60">
              <input
                type={reveal ? "text" : "password"}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="gsk_…"
                spellCheck={false}
                className="w-full bg-transparent font-mono text-sm text-ink-100 placeholder:text-ink-500"
              />
              <button
                onClick={() => setReveal((v) => !v)}
                className="shrink-0 text-ink-400 transition-colors hover:text-ink-100"
                title={reveal ? "Hide key" : "Show key"}
              >
                {reveal ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <p className="mt-2 text-xs leading-5 text-ink-400">
              Stored only in this browser's localStorage — requests go straight from
              your browser to Groq. Get a free key at{" "}
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-link hover:underline"
              >
                console.groq.com/keys <ExternalLink size={10} />
              </a>
              .
            </p>
            <button
              onClick={() => {
                onSaveKey(draft.trim());
                close();
              }}
              className="mt-3 rounded-full bg-ink-100 px-4 py-2 text-sm font-semibold text-ink-900 transition-transform hover:scale-[1.02] active:scale-95"
            >
              Save key
            </button>
          </section>

          <section className="rounded-xl border border-white/5 bg-ink-850 p-4">
            <h3 className="flex items-center gap-2 text-sm font-medium text-ink-100">
              <Zap size={14} className="text-ok" /> Live model sync
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-ink-400">
              The model list is fetched from Groq's{" "}
              <code className="rounded bg-ink-700 px-1 font-mono text-[11px] text-ink-200">
                /v1/models
              </code>{" "}
              endpoint, so new and retired models show up automatically as Groq
              updates them day to day.{" "}
              {modelsCount > 0 && (
                <span className="text-ink-300">
                  Currently {modelsCount} chat models available.
                </span>
              )}
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-medium text-danger">Danger zone</h3>
            {confirming ? (
              <div className="anim-fade flex items-center gap-2">
                <button
                  onClick={() => {
                    onClearAll();
                    setConfirming(false);
                  }}
                  className="rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] active:scale-95"
                >
                  Yes, delete everything
                </button>
                <button
                  onClick={() => setConfirming(false)}
                  className="rounded-full px-4 py-2 text-sm text-ink-300 hover:text-ink-100"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirming(true)}
                className="flex items-center gap-2 rounded-full border border-danger/40 px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger/10"
              >
                <Trash2 size={14} /> Clear all conversations
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
