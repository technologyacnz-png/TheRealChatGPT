import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  FileCode,
  Globe,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Plus,
  Square,
  X,
} from "lucide-react";
import type { Mode } from "../lib/store";

export interface Attachment {
  name: string;
  kind: "text" | "image";
  content?: string;
  dataUrl?: string;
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
  toast: (text: string) => void;
}

/** Downscale to <=1280px JPEG so it fits vision limits + localStorage. */
async function processImage(file: File): Promise<Attachment> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
  return { name: file.name, kind: "image", dataUrl };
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
  toast,
}: Props) {
  const [value, setValue] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);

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
      if (f.type.startsWith("image/")) {
        if (f.size > 8_000_000) {
          toast(`${f.name} is too large (max 8 MB)`);
          continue;
        }
        try {
          read.push(await processImage(f));
        } catch {
          toast(`Couldn't read ${f.name}`);
        }
      } else {
        if (f.size > 1_500_000) continue;
        read.push({ name: f.name, kind: "text", content: await f.text() });
      }
    }
    if (!read.length) return;
    if (mode === "build") {
      onAttachToWorkspace(read.filter((a) => a.kind === "text"));
      if (read.some((a) => a.kind === "image"))
        toast("Images aren't supported in Build mode yet");
    } else {
      setAttachments((prev) => [...prev, ...read]);
    }
    setPlusOpen(false);
  };

  const toggleMic = () => {
    const SR =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast("Speech recognition isn't supported in this browser");
      return;
    }
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    const base = value ? value + " " : "";
    rec.onresult = (e: any) => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript;
      setValue(base + transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      toast("Microphone error — check browser permissions");
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  const canSend = streaming || value.trim().length > 0 || attachments.length > 0;
  const hasImages = attachments.some((a) => a.kind === "image");

  return (
    <div className="w-full">
      <div className="relative">
        {plusOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setPlusOpen(false)} />
            <div className="anim-scalein absolute bottom-14 left-2 z-50 w-72 origin-bottom-left rounded-2xl border border-white/10 bg-ink-700 p-1.5 shadow-2xl">
              <button
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/5"
              >
                <span className="rounded-lg bg-ink-600 p-2 text-ink-200">
                  <Paperclip size={15} />
                </span>
                <span>
                  <span className="block text-sm font-medium text-ink-100">
                    {mode === "build" ? "Upload to workspace" : "Attach files or images"}
                  </span>
                  <span className="block text-xs text-ink-400">
                    {mode === "build"
                      ? "Add code or assets to the sandbox"
                      : "Images get analyzed with vision models"}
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
          accept="image/*,.txt,.md,.js,.mjs,.jsx,.ts,.tsx,.html,.htm,.css,.json,.py,.csv,.svg,.yml,.yaml,.sh,.log"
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
                  className="anim-scalein flex items-center gap-1.5 rounded-xl bg-ink-600 py-1 pl-1.5 pr-1.5 text-xs text-ink-200"
                >
                  {a.kind === "image" ? (
                    <img
                      src={a.dataUrl}
                      alt={a.name}
                      className="h-8 w-8 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="pl-1">
                      <FileCode size={13} className="text-link" />
                    </span>
                  )}
                  <span className="max-w-[120px] truncate">{a.name}</span>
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

          {hasImages && (
            <p className="anim-fade mb-1.5 flex items-center gap-1.5 text-[11px] text-ink-400">
              <ImageIcon size={11} className="text-link" />
              A vision model will analyze {attachments.filter((a) => a.kind === "image").length}{" "}
              image{attachments.filter((a) => a.kind === "image").length > 1 ? "s" : ""}
            </p>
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
              title="Add files or images"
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

            <button
              onClick={toggleMic}
              title={listening ? "Stop listening" : "Dictate with microphone"}
              className={`rounded-full p-2 transition-all ${
                listening
                  ? "bg-danger/20 text-danger"
                  : "text-ink-300 hover:bg-white/5 hover:text-ink-100"
              }`}
            >
              <Mic size={16} className={listening ? "animate-pulse" : ""} />
            </button>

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
          ? "Code goes straight to the sandbox — chat stays clean."
          : "ChatGPT can make mistakes. Check important info."}
      </p>
    </div>
  );
}
