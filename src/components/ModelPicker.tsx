import { useState } from "react";
import { Check, ChevronDown, Globe, RefreshCw, Sparkles, Zap } from "lucide-react";
import { fmtRpd, shortModel, timeAgo } from "../lib/store";
import type { ModelOption } from "../lib/store";

interface Props {
  current: string;
  models: ModelOption[];
  updatedAt: number | null;
  loading: boolean;
  error: string | null;
  onSelect: (id: string) => void;
  onRefresh: () => void;
}

function ctxLabel(n?: number): string {
  if (!n) return "—";
  if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M context`;
  return `${Math.round(n / 1000)}K context`;
}

export default function ModelPicker({
  current,
  models,
  updatedAt,
  loading,
  error,
  onSelect,
  onRefresh,
}: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex max-w-[240px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/5"
      >
        {current === "auto" && <Sparkles size={14} className="shrink-0 text-ok" />}
        <span className="truncate text-[15px] font-semibold tracking-tight text-ink-100">
          {shortModel(current) || "Choose model"}
        </span>
        <ChevronDown
          size={15}
          className={`shrink-0 text-ink-400 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <>
          <div className="anim-fade fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="anim-scalein absolute left-0 top-11 z-50 w-[350px] max-w-[calc(100vw-24px)] origin-top-left overflow-hidden rounded-2xl border border-white/10 bg-ink-700 shadow-2xl">
            <div className="max-h-[400px] overflow-y-auto p-1.5">
              {loading && models.length === 0 && (
                <div className="space-y-1 p-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-10 animate-pulse rounded-lg bg-white/5"
                    />
                  ))}
                </div>
              )}
              {error && models.length === 0 && (
                <div className="p-4 text-sm text-ink-300">
                  <p className="mb-2 text-danger">{error}</p>
                  <button
                    onClick={onRefresh}
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/15"
                  >
                    Retry
                  </button>
                </div>
              )}
              {models.map((m) => {
                const active = m.id === current;
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      onSelect(m.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active ? "bg-white/10" : "hover:bg-white/5"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink-100">
                          {shortModel(m.id)}
                        </span>
                        {m.id === "auto" && (
                          <span className="flex shrink-0 items-center gap-1 rounded-full bg-ok/15 px-2 py-px text-[10px] font-semibold text-ok">
                            <Sparkles size={10} /> AUTO-SWITCH
                          </span>
                        )}
                        {m.search && (
                          <span className="flex shrink-0 items-center gap-1 rounded-full bg-link/15 px-2 py-px text-[10px] font-semibold text-link">
                            <Globe size={10} /> LIVE SEARCH
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-400">
                        <span className="truncate">{m.blurb}</span>
                        {m.rpd && (
                          <span
                            title="Approximate on-demand requests-per-day ceiling"
                            className="shrink-0 rounded bg-ink-600/70 px-1.5 py-px font-mono text-[10px] text-ink-300"
                          >
                            {fmtRpd(m.rpd)}
                          </span>
                        )}
                      </p>
                    </div>
                    {active && <Check size={16} className="mt-1 shrink-0 text-ink-100" />}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-white/10 px-3.5 py-2.5">
              <span className="flex items-center gap-1.5 text-[11px] text-ink-400">
                <Zap size={11} className="text-ok" />
                {updatedAt
                  ? `Live from Groq · updated ${timeAgo(updatedAt)}`
                  : "Add an API key to sync live models"}
              </span>
              <button
                onClick={onRefresh}
                title="Refresh models"
                className="rounded-md p-1.5 text-ink-300 transition-colors hover:bg-white/10 hover:text-ink-100"
              >
                <RefreshCw size={13} className={loading ? "spin-slow" : ""} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
