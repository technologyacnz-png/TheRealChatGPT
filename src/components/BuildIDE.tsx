import { useCallback, useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  ChevronDown,
  Code2,
  ExternalLink,
  Eye,
  FileCode,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { buildPreview, langFromPath, monacoLang } from "../lib/files";
import type { Chat } from "../lib/store";

interface LogEntry {
  level: "log" | "warn" | "error" | "info" | "sys";
  text: string;
  t: string;
}

interface Props {
  chat: Chat;
  streaming: boolean;
  pendingFile: string | null;
  focusFile: { path: string; n: number } | null;
  onEditFile: (path: string, content: string) => void;
  onAddFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onQuickStart: (prompt: string) => void;
}

const LEVEL_COLOR: Record<LogEntry["level"], string> = {
  log: "text-ink-200",
  info: "text-link",
  warn: "text-warn",
  error: "text-danger",
  sys: "text-ink-400",
};

const LANG_DOT: Record<string, string> = {
  html: "text-[#e37933]",
  css: "text-[#5b9dd9]",
  javascript: "text-[#f1e05a]",
  jsx: "text-[#61dafb]",
  typescript: "text-[#3178c6]",
  tsx: "text-[#3178c6]",
  json: "text-ink-300",
  python: "text-[#3572a5]",
  markdown: "text-ink-300",
};

const QUICK_STARTS = [
  "Build a pomodoro timer with session stats",
  "Make a landing page for a specialty coffee roastery",
  "Create a playable snake game with high-score tracking",
  "Build a markdown notes app with live preview",
];

export default function BuildIDE({
  chat,
  streaming,
  pendingFile,
  focusFile,
  onEditFile,
  onAddFile,
  onDeleteFile,
  onQuickStart,
}: Props) {
  const [tab, setTab] = useState<"code" | "preview">("code");
  const [activePath, setActivePath] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [autoRun, setAutoRun] = useState(true);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const [runCount, setRunCount] = useState(0);
  const [newName, setNewName] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const prevChatId = useRef(chat.id);
  const prevKeys = useRef<string>("");

  const files = chat.files;
  const paths = Object.keys(files).sort();
  const active = activePath ? files[activePath] || null : null;

  const now = () => new Date().toLocaleTimeString([], { hour12: false });
  const pushLog = useCallback((level: LogEntry["level"], text: string) => {
    setLogs((prev) => [...prev.slice(-299), { level, text, t: now() }]);
  }, []);

  // jump to a file requested from the chat pane
  useEffect(() => {
    if (focusFile) {
      setActivePath(focusFile.path);
      setTab("code");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFile?.n]);

  // reset on chat switch
  useEffect(() => {
    if (prevChatId.current !== chat.id) {
      prevChatId.current = chat.id;
      setActivePath(null);
      setLogs([]);
      setSrcDoc(null);
      setRunCount(0);
      setTab("code");
    }
  }, [chat.id]);

  // keep a valid file selected; auto-open newly written files
  useEffect(() => {
    const key = paths.join("|");
    const prev = prevKeys.current;
    prevKeys.current = key;
    if (paths.length === 0) {
      setActivePath(null);
      return;
    }
    const newest = [...paths].sort(
      (a, b) => files[b].updatedAt - files[a].updatedAt
    )[0];
    if (!activePath || !files[activePath]) {
      setActivePath(newest);
      return;
    }
    if (key !== prev) {
      const added = paths.filter((p) => !prev.split("|").includes(p));
      if (added.length) setActivePath(added[added.length - 1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths.join("|")]);

  // sandbox console bridge
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { __sbx?: boolean; level?: string; text?: string };
      if (d && d.__sbx && d.level) {
        pushLog((d.level as LogEntry["level"]) || "log", d.text || "");
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [pushLog]);

  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [logs, consoleOpen]);

  const run = useCallback(
    (silent: boolean) => {
      const { html, warnings } = buildPreview(files);
      if (!html) {
        pushLog("warn", "Nothing to run yet — the workspace is empty.");
        return;
      }
      setLogs([]);
      pushLog("sys", `▶ Run #${runCount + 1} — ${paths.length} file${paths.length === 1 ? "" : "s"} bundled`);
      for (const w of warnings) pushLog("warn", w);
      setSrcDoc(html);
      setRunCount((c) => c + 1);
      if (!silent) setTab("preview");
    },
    [files, paths.length, pushLog, runCount]
  );

  // auto-run (debounced, skipped while the AI is still writing)
  useEffect(() => {
    if (!autoRun || streaming || paths.length === 0 || !srcDoc) return;
    const t = setTimeout(() => run(true), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    JSON.stringify(
      Object.values(files).map((f) => `${f.content.length}:${f.content.slice(0, 48)}`)
    ),
  ]);

  const openExternal = () => {
    if (!srcDoc) return;
    const url = URL.createObjectURL(new Blob([srcDoc], { type: "text/html" }));
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  /* ---------- empty state ---------- */
  if (paths.length === 0 && !streaming) {
    return (
      <div className="flex h-full items-center justify-center bg-ink-850 p-6">
        <div className="anim-rise w-full max-w-md rounded-2xl border border-dashed border-ink-600 bg-ink-800/60 p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-ink-700 text-link">
            <Code2 size={26} />
          </div>
          <h3 className="text-lg font-semibold text-ink-100">The sandbox is empty</h3>
          <p className="mt-2 text-sm leading-6 text-ink-400">
            Describe an app in the chat and watch the AI write real files here —
            then run them live in your browser.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {QUICK_STARTS.map((q) => (
              <button
                key={q}
                onClick={() => onQuickStart(q)}
                className="rounded-full border border-white/10 bg-ink-750 px-3.5 py-2 text-[13px] text-ink-200 transition-all hover:-translate-y-0.5 hover:border-link/40 hover:text-link"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ---------- IDE ---------- */
  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-850">
      {/* status bar */}
      <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-white/5 px-3">
        <span
          className={`live-dot h-2 w-2 rounded-full ${streaming ? "bg-warn" : "bg-ok"}`}
        />
        <span className="text-sm font-semibold text-ink-100">Sandbox</span>
        <span className="text-xs text-ink-400">
          {paths.length} file{paths.length === 1 ? "" : "s"}
        </span>
        {streaming && pendingFile && (
          <span className="flex items-center gap-1.5 truncate text-xs text-warn">
            <Loader2 size={11} className="spin-slow" />
            writing <span className="font-mono">{pendingFile}</span>
          </span>
        )}
        <div className="flex-1" />
        <button
          onClick={() => setAutoRun((v) => !v)}
          title="Re-run automatically after edits"
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
            autoRun
              ? "bg-white/10 text-ink-100"
              : "text-ink-400 hover:bg-white/5 hover:text-ink-200"
          }`}
        >
          <Zap size={11} className={autoRun ? "text-ok" : ""} /> Auto-run
        </button>
        {srcDoc && tab === "preview" && (
          <button
            onClick={() => run(true)}
            title="Refresh preview"
            className="rounded-lg p-1.5 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100"
          >
            <RefreshCw size={14} />
          </button>
        )}
        {srcDoc && (
          <button
            onClick={openExternal}
            title="Open preview in new tab"
            className="rounded-lg p-1.5 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100"
          >
            <ExternalLink size={14} />
          </button>
        )}
        <button
          onClick={() => run(false)}
          disabled={paths.length === 0}
          className="flex items-center gap-1.5 rounded-full bg-ink-100 px-3.5 py-1.5 text-[13px] font-semibold text-ink-900 transition-transform hover:scale-[1.04] active:scale-95 disabled:opacity-40"
        >
          <Play size={12} fill="currentColor" /> Run
        </button>
      </div>

      {/* tabs */}
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-white/5 px-2">
        <button
          onClick={() => setTab("code")}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-[13px] font-medium transition-colors ${
            tab === "code"
              ? "bg-ink-700 text-ink-100"
              : "text-ink-400 hover:bg-white/5 hover:text-ink-200"
          }`}
        >
          <Code2 size={13} /> Code
        </button>
        <button
          onClick={() => setTab("preview")}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-[13px] font-medium transition-colors ${
            tab === "preview"
              ? "bg-ink-700 text-ink-100"
              : "text-ink-400 hover:bg-white/5 hover:text-ink-200"
          }`}
        >
          <Eye size={13} /> Preview
        </button>
        <div className="flex-1" />
        <button
          onClick={() => setConsoleOpen((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-[13px] font-medium transition-colors ${
            consoleOpen
              ? "bg-ink-700 text-ink-100"
              : "text-ink-400 hover:bg-white/5 hover:text-ink-200"
          }`}
        >
          <Terminal size={13} /> Console
          {logs.filter((l) => l.level === "error").length > 0 && (
            <span className="rounded-full bg-danger px-1.5 text-[10px] font-bold text-white">
              {logs.filter((l) => l.level === "error").length}
            </span>
          )}
          <ChevronDown
            size={12}
            className={`transition-transform ${consoleOpen ? "" : "rotate-180"}`}
          />
        </button>
      </div>

      {/* body */}
      <div className="flex min-h-0 flex-1">
        {tab === "code" ? (
          <>
            {/* file tree */}
            <div className="flex w-44 shrink-0 flex-col border-r border-white/5 bg-ink-900/50">
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                  Files
                </span>
                <button
                  onClick={() => setNewName(newName === null ? "" : null)}
                  title="New file"
                  className="rounded-md p-1 text-ink-400 transition-colors hover:bg-white/5 hover:text-ink-100"
                >
                  {newName === null ? <Plus size={13} /> : <X size={13} />}
                </button>
              </div>
              {newName !== null && (
                <div className="px-2 pb-2">
                  <input
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newName.trim()) {
                        onAddFile(newName.trim());
                        setNewName(null);
                      }
                      if (e.key === "Escape") setNewName(null);
                    }}
                    onBlur={() => setNewName(null)}
                    placeholder="app.js"
                    className="w-full rounded-md bg-ink-700 px-2 py-1.5 font-mono text-xs text-ink-100 ring-1 ring-link/50 placeholder:text-ink-500"
                  />
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
                {paths.map((p) => {
                  const lang = langFromPath(p);
                  return (
                    <div key={p} className="group relative">
                      <button
                        onClick={() => setActivePath(p)}
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-xs transition-colors ${
                          activePath === p
                            ? "bg-ink-700 text-ink-100"
                            : "text-ink-300 hover:bg-white/5"
                        }`}
                      >
                        <FileCode
                          size={13}
                          className={`shrink-0 ${LANG_DOT[lang] || "text-ink-400"}`}
                        />
                        <span className="truncate">{p}</span>
                      </button>
                      <button
                        onClick={() => {
                          if (confirmDelete === p) {
                            onDeleteFile(p);
                            setConfirmDelete(null);
                          } else {
                            setConfirmDelete(p);
                            setTimeout(() => setConfirmDelete(null), 2200);
                          }
                        }}
                        title={confirmDelete === p ? "Click again to confirm" : "Delete file"}
                        className={`absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 transition-all ${
                          confirmDelete === p
                            ? "bg-danger text-white opacity-100"
                            : "text-ink-400 opacity-0 hover:bg-white/10 hover:text-danger group-hover:opacity-100"
                        }`}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* editor */}
            <div className="flex min-w-0 flex-1 flex-col">
              {active ? (
                <>
                  <div className="flex h-8 shrink-0 items-center gap-2 border-b border-white/5 bg-ink-900/30 px-3">
                    <span className="font-mono text-xs text-ink-300">{active.path}</span>
                    <span className="text-[10px] uppercase tracking-wide text-ink-500">
                      {langFromPath(active.path)}
                    </span>
                    <div className="flex-1" />
                    <span className="text-[10px] text-ink-500">
                      {active.content.length} chars · saved locally
                    </span>
                  </div>
                  <div className="min-h-0 flex-1">
                    <Editor
                      key={`${chat.id}:${active.path}`}
                      height="100%"
                      theme="vs-dark"
                      path={active.path}
                      language={monacoLang(active.path)}
                      value={active.content}
                      onChange={(v) => onEditFile(active.path, v ?? "")}
                      loading={
                        <div className="flex h-full items-center justify-center text-ink-400">
                          <Loader2 size={20} className="spin-slow" />
                        </div>
                      }
                      options={{
                        minimap: { enabled: false },
                        fontSize: 13,
                        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                        fontLigatures: true,
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        padding: { top: 12, bottom: 12 },
                        renderLineHighlight: "all",
                        smoothScrolling: true,
                        cursorBlinking: "smooth",
                        tabSize: 2,
                        wordWrap: "on",
                        lineNumbersMinChars: 3,
                        scrollbar: {
                          verticalScrollbarSize: 8,
                          horizontalScrollbarSize: 8,
                        },
                      }}
                    />
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center text-sm text-ink-500">
                  {streaming ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={15} className="spin-slow" /> Receiving files…
                    </span>
                  ) : (
                    "Select a file to edit"
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          /* preview */
          <div className="relative min-w-0 flex-1 bg-white">
            {srcDoc ? (
              <iframe
                key={runCount}
                title="Sandbox preview"
                srcDoc={srcDoc}
                sandbox="allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads"
                className="h-full w-full border-0"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 bg-ink-850 text-ink-400">
                <p className="text-sm">The app hasn't been run yet.</p>
                <button
                  onClick={() => run(false)}
                  className="flex items-center gap-1.5 rounded-full bg-ink-100 px-4 py-2 text-sm font-semibold text-ink-900 transition-transform hover:scale-105"
                >
                  <Play size={13} fill="currentColor" /> Run to preview
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* console */}
      {consoleOpen && (
        <div className="anim-fade flex h-40 shrink-0 flex-col border-t border-white/10 bg-ink-950">
          <div className="flex shrink-0 items-center justify-between border-b border-white/5 px-3 py-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
              Console
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setLogs([])}
                className="rounded px-2 py-0.5 text-[11px] text-ink-400 transition-colors hover:bg-white/5 hover:text-ink-100"
              >
                Clear
              </button>
              <button
                onClick={() => setConsoleOpen(false)}
                className="rounded p-1 text-ink-400 transition-colors hover:bg-white/5 hover:text-ink-100"
              >
                <X size={12} />
              </button>
            </div>
          </div>
          <div
            ref={consoleRef}
            className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-1.5 font-mono text-xs"
          >
            {logs.length === 0 && (
              <p className="text-ink-500">
                Console output from your app appears here when you run it.
              </p>
            )}
            {logs.map((l, i) => (
              <div key={i} className={`flex gap-2 ${LEVEL_COLOR[l.level]}`}>
                <span className="shrink-0 text-ink-500">{l.t}</span>
                <span className="whitespace-pre-wrap break-all">{l.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
