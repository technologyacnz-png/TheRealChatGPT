import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  Check,
  Code2,
  Copy,
  Globe,
  Loader2,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import Markdown from "./Markdown";
import { stripCodeFences } from "../lib/files";
import { fmtBytes, shortModel } from "../lib/store";
import type { Chat, Msg } from "../lib/store";

interface Props {
  chat: Chat;
  streamingId: string | null;
  pendingFile: string | null;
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

function MessageRow({
  m,
  chat,
  isLast,
  streaming,
  pendingFile,
  onRegenerate,
  onAutoRetry,
  onOpenFile,
  toast,
}: {
  m: Msg;
  chat: Chat;
  isLast: boolean;
  streaming: boolean;
  pendingFile: string | null;
  onRegenerate: () => void;
  onAutoRetry: () => void;
  onOpenFile: (path: string) => void;
  toast: (t: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<0 | 1 | -1>(0);

  if (m.role === "user") {
    return (
      <div className="anim-rise flex flex-col items-end gap-1.5">
        {m.images && m.images.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {m.images.map((img, i) => (
              <img
                key={i}
                src={img.url}
                alt={img.name}
                title={img.name}
                className="max-h-48 max-w-[240px] rounded-2xl border border-white/10 object-cover"
              />
            ))}
          </div>
        )}
        <div className="max-w-[75%] whitespace-pre-wrap rounded-3xl bg-ink-700 px-5 py-2.5 text-[15px] leading-7 text-ink-100">
          {m.content || (m.images?.length ? "What do you see in this image?" : "")}
        </div>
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

  const isBuild = chat.mode === "build";
  const shown = isBuild ? stripCodeFences(m.content) : m.content;
  const showTyping = streaming && !shown && !m.error && !isBuild;
  const showBuildProgress = streaming && isBuild && !m.error;

  return (
    <div className="anim-rise group">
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

      {m.error && !shown ? (
        <div className="anim-rise rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium text-danger">
            <AlertTriangle size={15} /> {m.error}
          </div>
          {m.errorKind === "size" && (
            <p className="mt-1 text-xs text-ink-300">
              The request exceeded this model's limits — switching models usually
              fixes it.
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
          {showBuildProgress && (
            <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-white/10 bg-ink-750 px-3.5 py-2.5 text-[13px] text-ink-200">
              <Loader2 size={14} className="spin-slow text-link" />
              {pendingFile ? (
                <span>
                  Writing <span className="font-mono text-link">{pendingFile}</span> to
                  the sandbox…
                </span>
              ) : (
                <span>Building in the sandbox…</span>
              )}
            </div>
          )}

          {showTyping ? (
            <div className="flex items-center gap-1.5 py-2">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          ) : (
            <div className={streaming && !isBuild ? "cursor-blink" : ""}>
              {shown ? (
                <Markdown content={shown} />
              ) : (
                !streaming &&
                !m.error && (
                  <p className="text-ink-400">
                    {isBuild
                      ? "Done — the files are in your sandbox."
                      : ""}
                  </p>
                )
              )}
            </div>
          )}

          {m.files && m.files.length > 0 && !streaming && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs font-medium text-ink-400">
                {m.files.length} file{m.files.length > 1 ? "s" : ""} written to sandbox
              </p>
              <div className="flex flex-wrap gap-1.5">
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
            </div>
          )}

          {!streaming && shown && (
            <>
              {m.meta && (
                <p className="mt-1.5 text-[11px] text-ink-500">
                  {shortModel(m.meta.model)} · {m.meta.secs.toFixed(1)}s · ~
                  {m.meta.tokens.toLocaleString()} tokens ·{" "}
                  {Math.max(1, Math.round(m.meta.tokens / Math.max(0.1, m.meta.secs)))}{" "}
                  tok/s
                </p>
              )}
              <div className="mt-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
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
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function ChatView({
  chat,
  streamingId,
  pendingFile,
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
  }, [chat.messages, pendingFile]);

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
              pendingFile={pendingFile}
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
