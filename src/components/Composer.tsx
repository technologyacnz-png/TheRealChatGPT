import { useEffect, useRef, useState } from "react";
import { ArrowUp, FileCode, Globe, Paperclip, Plus, Square, X } from "lucide-react";
import type { Mode } from "../lib/store";

export interface Attachment {
  name: string;
  content: string;
}

interface Props {
  mode: Mode;
  streaming: boolean;
  searchOn: boolean;
  onToggleSearch: () => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onAttachToWorkspace: (files: Attachment[]) => void;
  hasKey: boolean;
  onNeedKey: () => void;
}

export default function Composer({
  mode,
  streaming,
  searchOn,
  onToggleSearch,
  onSend,
  onStop,
  onAttachToWorkspace,
  hasKey,
  onNeedKey,
}: Props) {
  const [value, setValue] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, [value]);

  const submit = () => {
    if (streaming) return;
    if (!hasKey) {
      onNeedKey();
      return;
    }
    if (!value.trim() && attachments.length === 0) return;
    onSend(value.trim(), attachments);
    setValue("");
    setAttachments([]);
    if (taRef.current) taRef.current.style.height = "0px";
  };

  const handleFiles = async (list: FileList | null) => {
    if (!list) return;
    const read: Attachment[] = [];
    for (const f of Array.from(list).slice(0, 6)) {
      if (f.size > 1_500_000) continue;
      const content = await f.text();
      read.push({ name: f.name, content });
    }
    if (!read.length) return;
    if (mode === "build") {
      onAttachToWorkspace(read);
    } else {
      setAttachments((prev) => [...prev, ...read]);
    }
    setPlusOpen(false);
  };

  const canSend = streaming || value.trim().length > 0 || attachments.length > 0;

  return (
    <div className="w-full">
      <div className="relative">
        {plusOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setPlusOpen(false)} />
            <div className="anim-scalein absolute bottom-14 left-2 z-50 w-64 origin-bottom-left rounded-2xl border border-white/10 bg-ink-700 p-1.5 shadow-2xl">
              <button
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/5"
              >
                <span className="rounded-lg bg-ink-600 p-2 text-ink-200">
                  <Paperclip size={15} />
                </span>
                <span>
                  <span className="block text-sm font-medium text-ink-100">
                    {mode === "build" ? "Upload to workspace" : "Attach files"}
                  </span>
                  <span className="block text-xs text-ink-400">
                    {mode === "build"
                      ? "Add code or assets to the sandbox"
                      : "Text, code or docs as context"}
                  </span>
                </span>
              </button>
            </div>
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".txt,.md,.js,.mjs,.jsx,.ts,.tsx,.html,.htm,.css,.json,.py,.csv,.svg,.yml,.yaml,.sh,.log"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="rounded-[26px] bg-ink-700 px-4 pb-2.5 pt-3 shadow-[0_8px_30px_rgba(0,0,0,0.25)] ring-1 ring-white/5 transition-shadow focus-within:ring-white/15">
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((a, i) => (
                <span
                  key={`${a.name}-${i}`}
                  className="anim-fade flex items-center gap-1.5 rounded-full bg-ink-600 py-1 pl-2.5 pr-1.5 text-xs text-ink-200"
                >
                  <FileCode size={12} className="text-link" />
                  <span className="max-w-[140px] truncate">{a.name}</span>
                  <button
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, j) => j !== i))
                    }
                    className="rounded-full p-0.5 hover:bg-white/10"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            ref={taRef}
            rows={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={
              mode === "build" ? "Describe the app to build…" : "Message ChatGPT…"
            }
            className="max-h-[200px] w-full resize-none bg-transparent text-[15px] leading-6 text-ink-100 placeholder:text-ink-400"
          />

          <div className="mt-1 flex items-center gap-1.5">
            <button
              onClick={() => setPlusOpen((v) => !v)}
              title="Add files"
              className={`rounded-full p-2 transition-colors ${
                plusOpen
                  ? "bg-white/15 text-ink-100"
                  : "text-ink-300 hover:bg-white/5 hover:text-ink-100"
              }`}
            >
              <Plus size={17} />
            </button>

            <button
              onClick={onToggleSearch}
              title="Search the live web before answering"
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-all ${
                searchOn
                  ? "bg-ink-100 text-ink-900"
                  : "text-ink-300 hover:bg-white/5 hover:text-ink-100"
              }`}
            >
              <Globe size={14} />
              Search
              {searchOn && (
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-ok" />
              )}
            </button>

            <div className="flex-1" />

            {streaming ? (
              <button
                onClick={onStop}
                title="Stop generating"
                className="anim-fade flex h-9 w-9 items-center justify-center rounded-full bg-ink-100 text-ink-900 transition-transform hover:scale-105"
              >
                <Square size={13} fill="currentColor" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={!canSend}
                title="Send message"
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
                  canSend
                    ? "bg-ink-100 text-ink-900 hover:scale-105"
                    : "cursor-default bg-ink-500 text-ink-800"
                }`}
              >
                <ArrowUp size={17} strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-ink-400">
        {mode === "build"
          ? "Sandbox runs AI-generated code locally in your browser."
          : "ChatGPT can make mistakes. Check important info."}
      </p>
    </div>
  );
}
