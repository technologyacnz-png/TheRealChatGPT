import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  Brain,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Globe,
  Loader2,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import Markdown from "./Markdown";
import { fmtBytes, shortModel } from "../lib/store";
import type { Chat, Msg, StepItem } from "../lib/store";

interface Props {
  chat: Chat;
  streamingId: string | null;
  onRegenerate: () => void;
  onAutoRetry: () => void;
  onOpenFile: (path: string) => void;
  toast: (t: string) => void;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/* ---------------- Thinking panel ---------------- */

function checkpointsFor(m: Msg, streaming: boolean): string[] {
  if (m.thinking) {
    return m.thinking
      .split(/\n+/)
      .map((l) => l.replace(/^[>\-*\s]+/, "").trim())
      .filter((l) => l.length > 2)
      .map((l) => (l.length > 150 ? l.slice(0, 150) + "…" : l));
  }
  if (streaming && !m.content && !m.error) {
    const list = ["Reading your message"];
    if (m.searched) list.push("Searching the live web");
    list.push("Composing the answer");
    return list;
  }
  return [];
}

function ThinkingPanel({ m, streaming }: { m: Msg; streaming: boolean }) {
  const waiting = streaming && !m.content && !m.error;
  const hasTrace = !!m.thinking;
  const [open, setOpen] = useState(streaming);

  useEffect(() => {
    if (streaming) setOpen(true);
    else setOpen(false);
  }, [streaming]);

  const points = checkpointsFor(m, streaming);
  if (!waiting && !hasTrace) return null;
  if (!streaming && !hasTrace && !(m.thinkMs && m.thinkMs > 500)) return null;

  const secs = m.thinkMs ? (m.thinkMs / 1000).toFixed(1) : null;
  const shown = points.slice(0, 7);
  const extra = points.length - shown.length;

  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="group flex items-center gap-1.5 rounded-full px-1 py-0.5 text-left"
      >
        <Brain
          size={14}
          className={streaming ? "animate-pulse text-link" : "text-ink-400"}
        />
        <span
          className={`text-[13px] font-medium ${
            streaming ? "think-glow" : "text-ink-300 group-hover:text-ink-100"
          }`}
        >
          {streaming ? "Thinking…" : `Thought for ${secs ? `${secs}s` : "a moment"}`}
        </span>
        <ChevronDown
          size={13}
          className={`text-ink-400 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="anim-fade relative mt-2 ml-[6px] border-l border-ink-600/70 pl-4">
          <span className="think-line pointer-events-none absolute -left-px top-1 h-[calc(100%-8px)] w-px bg-gradient-to-b from-link/70 via-link/25 to-transparent" />
          <div className="space-y-2 pb-1">
            {shown.map((p, i) => {
              const isLive = streaming && i === shown.length - 1;
              const done = !streaming || i < shown.length - 1;
              return (
                <div key={i} className="flex items-start gap-2.5">
                  <span
                    className={`relative mt-[5px] h-[9px] w-[9px] shrink-0 rounded-full ${
                      isLive
                        ? "think-dot-live bg-link"
                        : done
                          ? "bg-ok"
                          : "border border-ink-500 bg-ink-800"
                    }`}
                  />
                  <span
                    className={`font-mono text-xs leading-5 ${
                      isLive ? "text-ink-100" : "text-ink-400"
                    }`}
                  >
                    {p}
                  </span>
                </div>
              );
            })}
            {extra > 0 && (
              <span className="block pl-[18px] font-mono text-[11px] text-ink-500">
                +{extra} more checkpoints
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Build checklist ---------------- */

function StepCard({ steps, streaming }: { steps: StepItem[]; streaming: boolean }) {
  const allDone = steps.every((s) => s.done);
  return (
    <div className="anim-rise mb-3 rounded-xl border border-white/8 bg-ink-750/80 px-4 py-3">
      <div className="mb-2 flex items-center gap-2">
        {streaming && !allDone ? (
          <Loader2 size={14} className="spin-slow text-link" />
        ) : (
          <Code2 size={14} className="text-link" />
        )}
        <span className="text-[13px] font-semibold text-ink-100">
          {streaming && !allDone ? "Building in the sandbox" : "Sandbox activity"}
        </span>
      </div>
      <div className="space-y-1.5">
        {steps.map((s, i) => (
          <div key={i} className="flex items-center gap-2.5">
            {s.done ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ok/15">
                <Check size={11} className="text-ok" />
              </span>
            ) : i === steps.findIndex((x) => !x.done) && streaming ? (
              <Loader2 size={14} className="spin-slow shrink-0 text-link" />
            ) : (
              <span className="mx-[3px] h-2 w-2 shrink-0 rounded-full border border-ink-500" />
            )}
            <span
              className={`truncate font-mono text-xs ${
                s.done ? "text-ink-300" : "text-ink-100"
              }`}
            >
              {s.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Message row ---------------- */

function MessageRow({
  m,
  chat,
  isLast,
  streaming,
  onRegenerate,
  onAutoRetry,
  onOpenFile,
  toast,
}: {
  m: Msg;
  chat: Chat;
  isLast: boolean;
  streaming: boolean;
  onRegenerate: () => void;
  onAutoRetry: () => void;
  onOpenFile: (path: string) => void;
  toast: (t: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<0 | 1 | -1>(0);

  if (m.role === "user") {
    return (
      <div className="anim-rise flex flex-col items-end gap-2">
        {m.images && m.images.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            {m.images.map((img, i) => (
              <img
                key={i}
                src={img.url}
                alt={img.name}
                className="max-h-44 rounded-2xl border border-white/10 object-contain"
              />
            ))}
          </div>
        )}
        {m.content && (
          <div className="max-w-[75%] whitespace-pre-wrap rounded-3xl bg-ink-700 px-5 py-2.5 text-[15px] leading-7 text-ink-100">
            {m.content}
          </div>
        )}
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const waiting = streaming && !m.content && !m.error;
  const steps: StepItem[] | null =
    m.steps && m.steps.length
      ? m.steps
      : streaming && chat.mode === "build"
        ? [{ label: "Reading your request", done: false }]
        : null;
  // In Build mode the code lives in the sandbox — never let raw code blocks
  // render in the chat column (the activity feed + file chips cover it).
  const buildStreaming = chat.mode === "build" && streaming;
  const shownContent = buildStreaming ? "" : m.content;

  return (
    <div className="anim-rise group">
      <ThinkingPanel m={m} streaming={streaming} />

      {steps && <StepCard steps={steps} streaming={streaming} />}

      {m.searched && (
        <div className="mb-2">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-400">
            <Globe size={12} className="text-link" />
            Searched the live web
            {m.sources && m.sources.length > 0 && ` · ${m.sources.length} sources`}
          </div>
          {m.sources && m.sources.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {m.sources.slice(0, 6).map((s) => (
                <a
                  key={s.url}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  title={s.title}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-ink-750 px-2 py-1 text-xs text-ink-300 transition-colors hover:border-white/20 hover:bg-ink-700 hover:text-ink-100"
                >
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${hostOf(s.url)}&sz=32`}
                    alt=""
                    className="h-3.5 w-3.5 rounded-sm"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                  {hostOf(s.url)}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {m.error && !shownContent ? (
        <div className="anim-rise rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium text-danger">
            <AlertTriangle size={15} /> {m.error}
          </div>
          {m.errorKind === "size" && (
            <p className="mt-1 text-xs text-ink-300">
              The request exceeded this model's limits — retrying with another model
              usually fixes it.
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {m.suggestedModel && (
              <button
                onClick={onAutoRetry}
                className="flex items-center gap-1.5 rounded-full bg-ink-100 px-3.5 py-1.5 text-xs font-semibold text-ink-900 transition-transform hover:scale-[1.03] active:scale-95"
              >
                <ArrowRightLeft size={12} />
                Switch to {shortModel(m.suggestedModel)} & retry
              </button>
            )}
            <button
              onClick={onRegenerate}
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-ink-100 transition-colors hover:bg-white/15"
            >
              <RefreshCw size={12} /> Try again
            </button>
          </div>
        </div>
      ) : (
        <>
          {shownContent ? (
            <div className={streaming ? "cursor-blink" : ""}>
              <Markdown content={shownContent} />
            </div>
          ) : waiting && !steps ? (
            <div className="flex items-center gap-1.5 py-2">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          ) : null}

          {m.files && m.files.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {m.files.map((p) => (
                <button
                  key={p}
                  onClick={() => onOpenFile(p)}
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-ink-750 px-2.5 py-1.5 font-mono text-xs text-ink-200 transition-colors hover:border-link/40 hover:bg-ink-700 hover:text-link"
                >
                  <Code2 size={12} className="text-link" />
                  {p}
                  {chat.files[p] && (
                    <span className="text-ink-400">
                      {fmtBytes(chat.files[p].content.length)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {!streaming && (m.content || m.files?.length) && (
            <>
              <div className="mt-1.5 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                <button
                  onClick={copy}
                  title="Copy"
                  className="rounded-md p-1.5 text-ink-400 transition-colors hover:bg-white/5 hover:text-ink-100"
                >
                  {copied ? <Check size={15} className="text-ok" /> : <Copy size={15} />}
                </button>
                <button
                  onClick={() => setVote(vote === 1 ? 0 : 1)}
                  title="Good response"
                  className={`rounded-md p-1.5 transition-colors hover:bg-white/5 ${
                    vote === 1 ? "text-ok" : "text-ink-400 hover:text-ink-100"
                  }`}
                >
                  <ThumbsUp size={15} />
                </button>
                <button
                  onClick={() => setVote(vote === -1 ? 0 : -1)}
                  title="Bad response"
                  className={`rounded-md p-1.5 transition-colors hover:bg-white/5 ${
                    vote === -1 ? "text-danger" : "text-ink-400 hover:text-ink-100"
                  }`}
                >
                  <ThumbsDown size={15} />
                </button>
                {isLast && (
                  <button
                    onClick={onRegenerate}
                    title="Regenerate"
                    className="rounded-md p-1.5 text-ink-400 transition-colors hover:bg-white/5 hover:text-ink-100"
                  >
                    <RefreshCw size={15} />
                  </button>
                )}
              </div>
              {m.meta && (
                <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-ink-500">
                  <span className="text-ink-400">{shortModel(m.meta.model)}</span>
                  <span>·</span>
                  <span>{m.meta.secs.toFixed(1)}s</span>
                  <span>·</span>
                  <span>~{m.meta.tokens} tokens</span>
                  <span>·</span>
                  <span>{Math.max(1, Math.round(m.meta.tokens / Math.max(0.1, m.meta.secs)))} tok/s</span>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- List ---------------- */

export default function ChatView({
  chat,
  streamingId,
  onRegenerate,
  onAutoRetry,
  onOpenFile,
  toast,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState(true);
  const stickRef = useRef(true);
  stickRef.current = stick;

  useEffect(() => {
    if (stickRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chat.messages]);

  const lastAssistantIdx = (() => {
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      if (chat.messages[i].role === "assistant") return i;
    }
    return -1;
  })();

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
        }}
        className="h-full overflow-y-auto"
      >
        <div className="mx-auto max-w-3xl space-y-7 px-4 py-6 md:px-6">
          {chat.messages.map((m, i) => (
            <MessageRow
              key={m.id}
              m={m}
              chat={chat}
              isLast={i === lastAssistantIdx}
              streaming={streamingId === m.id}
              onRegenerate={onRegenerate}
              onAutoRetry={onAutoRetry}
              onOpenFile={onOpenFile}
              toast={toast}
            />
          ))}
          <div className="h-2" />
        </div>
      </div>
      {!stick && (
        <button
          onClick={() => {
            if (scrollRef.current) {
              scrollRef.current.scrollTo({
                top: scrollRef.current.scrollHeight,
                behavior: "smooth",
              });
            }
            setStick(true);
          }}
          title="Scroll to bottom"
          className="anim-fade absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-ink-700 p-2 text-ink-200 shadow-lg transition-transform hover:scale-110"
        >
          <ArrowDown size={16} />
        </button>
      )}
    </div>
  );
}
