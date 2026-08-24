import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  KeyRound,
  MessageSquare,
  PanelLeft,
  Settings as SettingsIcon,
} from "lucide-react";
import Sidebar from "./components/Sidebar";
import ModelPicker from "./components/ModelPicker";
import Composer from "./components/Composer";
import type { Attachment } from "./components/Composer";
import ChatView from "./components/ChatView";
import BuildIDE from "./components/BuildIDE";
import SettingsModal from "./components/SettingsModal";
import Logo from "./components/Logo";
import { ApiError, fetchModels, streamChat, webFallbackSearch } from "./lib/groq";
import type { ChatMessage } from "./lib/groq";
import { langFromPath, parseCodeFiles } from "./lib/files";
import {
  AUTO_MODEL,
  KEYS,
  PINNED_MODELS,
  buildSystemPrompt,
  chatSystemPrompt,
  isCompound,
  liveSearchPrompt,
  load,
  nextFallback,
  resolveModel,
  save,
  uid,
} from "./lib/store";
import type {
  Chat,
  ErrorKind,
  Mode,
  ModelInfo,
  ModelOption,
  Msg,
  Settings,
  Source,
  VFile,
} from "./lib/store";

const CHAT_SUGGESTIONS = [
  "Search the web for today's top AI news",
  "Explain how Groq's LPU inference works",
  "Write a haiku about the speed of light",
  "Plan a 3-day trip to Tokyo on a budget",
];

const BUILD_SUGGESTIONS = [
  "Build a pomodoro timer with session stats",
  "Make a landing page for a specialty coffee roastery",
  "Create a playable snake game with high-score tracking",
  "Build a markdown notes app with live preview",
];

interface ModelsCache {
  at: number;
  data: ModelInfo[];
}

export default function App() {
  /* ---------------- state ---------------- */
  const [chats, setChats] = useState<Record<string, Chat>>(() => load(KEYS.chats, {}));
  const [activeId, setActiveId] = useState<string | null>(() =>
    load<string | null>(KEYS.active, null)
  );
  const [settings, setSettings] = useState<Settings>(() =>
    load(KEYS.settings, { apiKey: "", model: "auto" })
  );
  const [models, setModels] = useState<ModelInfo[]>(() => {
    const c = load<ModelsCache>(KEYS.models, { at: 0, data: [] });
    return c.data || [];
  });
  const [modelsAt, setModelsAt] = useState<number | null>(() => {
    const c = load<ModelsCache>(KEYS.models, { at: 0, data: [] });
    return c.at || null;
  });
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [deskSidebar, setDeskSidebar] = useState(true);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [searchOn, setSearchOn] = useState(true);
  const [pendingMode, setPendingMode] = useState<Mode>("chat");
  const [pendingFilePath, setPendingFilePath] = useState<string | null>(null);
  const [focusFile, setFocusFile] = useState<{ path: string; n: number } | null>(null);
  const [toasts, setToasts] = useState<{ id: string; text: string }[]>([]);
  const [idePct, setIdePct] = useState(58);

  const abortRef = useRef<AbortController | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(false);

  const chatList = useMemo(() => Object.values(chats), [chats]);
  const active = activeId ? chats[activeId] || null : null;
  const mode: Mode = active ? active.mode : pendingMode;

  /* ---------------- persistence ---------------- */
  useEffect(() => save(KEYS.chats, chats), [chats]);
  useEffect(() => save(KEYS.active, activeId), [activeId]);
  useEffect(() => save(KEYS.settings, settings), [settings]);
  useEffect(() => {
    if (activeId && !chats[activeId]) setActiveId(null);
  }, [activeId, chats]);

  /* ---------------- toasts ---------------- */
  const toast = useCallback((text: string) => {
    const id = uid();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  /* ---------------- live models ---------------- */
  const refreshModels = useCallback(async () => {
    if (!settings.apiKey) return;
    setModelsLoading(true);
    setModelsError(null);
    try {
      const data = await fetchModels(settings.apiKey);
      const at = Date.now();
      setModels(data);
      setModelsAt(at);
      save(KEYS.models, { at, data });
    } catch (e) {
      setModelsError(e instanceof Error ? e.message : "Failed to fetch models");
    } finally {
      setModelsLoading(false);
    }
  }, [settings.apiKey]);

  useEffect(() => {
    if (!settings.apiKey) return;
    const stale = !modelsAt || Date.now() - modelsAt > 3600e3;
    if (models.length === 0 || stale) refreshModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.apiKey]);

  const mergedModels: ModelOption[] = useMemo(() => {
    const opts: ModelOption[] = [AUTO_MODEL, ...PINNED_MODELS];
    const pinned = new Set(PINNED_MODELS.map((p) => p.id));
    const rest = models
      .filter((m) => !pinned.has(m.id))
      .sort((a, b) => (b.context_window || 0) - (a.context_window || 0));
    for (const m of rest) {
      opts.push({
        ...m,
        blurb: m.owned_by ? `${m.owned_by} · Groq` : "Groq-hosted model",
        search: isCompound(m.id),
      });
    }
    return opts;
  }, [models]);

  /* ---------------- chat helpers ---------------- */
  const patchChat = useCallback((id: string, fn: (c: Chat) => Chat) => {
    setChats((prev) => (prev[id] ? { ...prev, [id]: fn(prev[id]) } : prev));
  }, []);

  const patchMsg = useCallback(
    (chatId: string, msgId: string, fn: (m: Msg) => Msg) => {
      patchChat(chatId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === msgId ? fn(m) : m)),
      }));
    },
    [patchChat]
  );

  const createChat = useCallback((m: Mode): Chat => {
    const now = Date.now();
    return {
      id: uid(),
      title: "New chat",
      createdAt: now,
      updatedAt: now,
      mode: m,
      messages: [],
      files: {},
    };
  }, []);

  /* ---------------- streaming core ---------------- */
  const runAssistant = useCallback(
    async (chatId: string, chatMode: Mode, fullHistory: ChatMessage[]) => {
      const apiKey = settings.apiKey;
      if (!apiKey) return;
      const model = resolveModel(settings.model, models);
      const asstId = uid();
      patchChat(chatId, (c) => ({
        ...c,
        messages: [
          ...c.messages,
          { id: asstId, role: "assistant", content: "", ts: Date.now(), model },
        ],
      }));
      setStreamingId(asstId);
      setPendingFilePath(null);

      const abort = new AbortController();
      abortRef.current = abort;
      let content = "";
      let sources: Source[] | undefined;
      let searched = false;
      const written = new Set<string>();
      let parseTimer: ReturnType<typeof setTimeout> | null = null;

      const applyFiles = () => {
        const { files: parsed, pending } = parseCodeFiles(content);
        setPendingFilePath(pending ? pending.path : null);
        const updates: Record<string, VFile> = {};
        for (const f of parsed) {
          updates[f.path] = {
            path: f.path,
            lang: f.lang,
            content: f.content,
            updatedAt: Date.now(),
          };
          written.add(f.path);
        }
        if (Object.keys(updates).length) {
          patchChat(chatId, (c) => ({
            ...c,
            files: { ...c.files, ...updates },
            updatedAt: Date.now(),
          }));
        }
      };

      try {
        const sys: ChatMessage[] = [
          {
            role: "system",
            content: chatMode === "build" ? buildSystemPrompt() : chatSystemPrompt(),
          },
        ];
        if (searchOn) {
          if (isCompound(model)) {
            searched = true; // native Groq web search runs server-side
          } else {
            const query =
              [...fullHistory].reverse().find((m) => m.role === "user")?.content || "";
            const hits = await webFallbackSearch(query.slice(0, 300));
            if (hits.length) {
              searched = true;
              sources = hits;
              sys.push({ role: "system", content: liveSearchPrompt(hits) });
            }
          }
        }

        // On "request too large" failures, retry with a shorter history.
        const attempts = [24, 8, 2];
        let lastErr: unknown = null;
        for (const n of attempts) {
          const hist = fullHistory.slice(-n);
          content = "";
          searched = isCompound(model) && searchOn;
          try {
            await streamChat({
              apiKey,
              model,
              messages: [...sys, ...hist],
              signal: abort.signal,
              onDelta: (t) => {
                content += t;
                const snap = content;
                patchMsg(chatId, asstId, (m) => ({ ...m, content: snap }));
                if (chatMode === "build" && !parseTimer) {
                  parseTimer = setTimeout(() => {
                    parseTimer = null;
                    applyFiles();
                  }, 160);
                }
              },
              onSources: (s) => {
                sources = s;
                searched = true;
              },
            });
            lastErr = null;
            break;
          } catch (e) {
            lastErr = e;
            if (abort.signal.aborted) throw e;
            const tooBig =
              e instanceof ApiError &&
              (e.status === 413 || /too large|token/i.test(e.message));
            if (tooBig && n > attempts[attempts.length - 1]) {
              toast("Request too large — retrying with a shorter history");
              continue;
            }
            throw e;
          }
        }
        if (lastErr) throw lastErr;

        if (chatMode === "build") applyFiles();
        patchMsg(chatId, asstId, (m) => ({
          ...m,
          content,
          sources,
          searched,
          files: written.size ? [...written] : undefined,
        }));
        patchChat(chatId, (c) => ({ ...c, updatedAt: Date.now() }));
      } catch (e) {
        const aborted = e instanceof Error && e.name === "AbortError";
        if (chatMode === "build" && content) applyFiles();
        const kind: ErrorKind =
          e instanceof ApiError ? e.kind : aborted ? "other" : "network";
        const suggested = aborted ? undefined : nextFallback(model, models, kind) || undefined;
        patchMsg(chatId, asstId, (m) => ({
          ...m,
          content,
          sources,
          searched,
          files: written.size ? [...written] : undefined,
          error: aborted ? undefined : e instanceof Error ? e.message : "Something went wrong",
          errorKind: aborted ? undefined : kind,
          suggestedModel: suggested,
          stopped: aborted || undefined,
        }));
        if (!aborted && !content) {
          if (kind === "auth") toast("Invalid API key — update it in Settings");
          else if (kind === "rate") toast("Rate limited by Groq — wait a moment and retry");
          else toast("Request failed — check your API key or model");
        }
      } finally {
        if (parseTimer) clearTimeout(parseTimer);
        setPendingFilePath(null);
        setStreamingId(null);
        abortRef.current = null;
      }
    },
    [models, patchChat, patchMsg, searchOn, settings.apiKey, settings.model, toast]
  );

  /* ---------------- actions ---------------- */
  const send = (text: string, attachments: Attachment[]) => {
    if (streamingId) return;
    if (!settings.apiKey) {
      setSettingsOpen(true);
      toast("Add your Groq API key to start chatting");
      return;
    }
    const chatMode = active ? active.mode : pendingMode;
    let prompt = text;
    if (chatMode === "chat" && attachments.length) {
      prompt +=
        "\n\n" +
        attachments
          .map(
            (a) =>
              `Attached file \`${a.name}\`:\n\`\`\`\n${a.content.slice(0, 20000)}\n\`\`\``
          )
          .join("\n\n");
    }

    const histBase: ChatMessage[] = (active?.messages || [])
      .filter((m) => !m.error && m.content)
      .map((m) => ({ role: m.role, content: m.content }))
      .slice(-24);

    let chatId = active?.id;
    if (!chatId) {
      const c = createChat(chatMode);
      chatId = c.id;
      setChats((p) => ({ ...p, [c.id]: c }));
      setActiveId(c.id);
    }

    const wsFiles: Record<string, VFile> = {};
    if (chatMode === "build") {
      for (const a of attachments) {
        wsFiles[a.name] = {
          path: a.name,
          lang: langFromPath(a.name),
          content: a.content,
          updatedAt: Date.now(),
        };
      }
    }

    const isFirst = (active?.messages.length ?? 0) === 0;
    const title = isFirst
      ? (text.trim() || attachments[0]?.name || "New chat").slice(0, 48)
      : undefined;
    const userMsg: Msg = { id: uid(), role: "user", content: prompt, ts: Date.now() };
    const targetId = chatId;
    patchChat(targetId, (c) => ({
      ...c,
      title: title ?? c.title,
      updatedAt: Date.now(),
      files: { ...c.files, ...wsFiles },
      messages: [...c.messages, userMsg],
    }));
    if (Object.keys(wsFiles).length) {
      toast(`${attachments.length} file${attachments.length > 1 ? "s" : ""} added to workspace`);
    }
    runAssistant(targetId, chatMode, [...histBase, { role: "user", content: prompt }]);
  };

  const regenerate = () => {
    if (!active || streamingId || !settings.apiKey) return;
    const msgs = active.messages;
    let idx = msgs.length - 1;
    while (idx >= 0 && msgs[idx].role === "assistant") idx--;
    if (idx < 0) return;
    const kept = msgs.slice(0, idx + 1);
    patchChat(active.id, (c) => ({ ...c, messages: kept }));
    const history: ChatMessage[] = kept
      .filter((m) => !m.error && m.content)
      .map((m) => ({ role: m.role, content: m.content }))
      .slice(-24);
    runAssistant(active.id, active.mode, history);
  };

  /** Retry on the suggested fallback model (keeps Auto on "auto"). */
  const autoRetry = () => {
    if (!active || streamingId || !settings.apiKey) return;
    const failed = [...active.messages].reverse().find((m) => m.role === "assistant");
    const target = failed?.suggestedModel;
    if (!target) {
      regenerate();
      return;
    }
    if (settings.model === "auto") {
      setSettings((s) => ({ ...s, model: target }));
      toast(`Auto switched to ${target.replace(/^(meta-llama|mistralai)\//, "")}`);
    }
    const msgs = active.messages.filter((m) => !(m.role === "assistant" && m.error));
    patchChat(active.id, (c) => ({ ...c, messages: msgs }));
    const history: ChatMessage[] = msgs
      .filter((m) => !m.error && m.content)
      .map((m) => ({ role: m.role, content: m.content }))
      .slice(-24);
    window.setTimeout(() => runAssistant(active.id, active.mode, history), 60);
  };

  const stop = () => abortRef.current?.abort();

  const switchMode = (m: Mode) => {
    if (active) {
      patchChat(active.id, (c) => ({ ...c, mode: m, updatedAt: Date.now() }));
    } else {
      setPendingMode(m);
    }
  };

  const attachToWorkspace = (files: Attachment[]) => {
    const updates: Record<string, VFile> = {};
    for (const a of files) {
      updates[a.name] = {
        path: a.name,
        lang: langFromPath(a.name),
        content: a.content,
        updatedAt: Date.now(),
      };
    }
    if (active && active.mode === "build") {
      patchChat(active.id, (c) => ({ ...c, files: { ...c.files, ...updates } }));
    } else {
      const c = createChat("build");
      c.files = updates;
      setChats((p) => ({ ...p, [c.id]: c }));
      setActiveId(c.id);
    }
    toast(`${files.length} file${files.length > 1 ? "s" : ""} added to workspace`);
  };

  const saveKey = (k: string) => {
    setSettings((s) => ({ ...s, apiKey: k }));
    toast(k ? "API key saved — models syncing" : "API key removed");
    if (k) setTimeout(refreshModels, 50);
  };

  const deleteChat = (id: string) => {
    setChats((p) => {
      const n = { ...p };
      delete n[id];
      return n;
    });
    if (activeId === id) setActiveId(null);
    toast("Conversation deleted");
  };

  /* ---------------- render ---------------- */
  const isEmpty = !active || active.messages.length === 0;
  const showIde = !!active && active.mode === "build";

  return (
    <div className="flex h-full overflow-hidden bg-ink-800">
      <Sidebar
        open={mobileSidebar}
        deskOpen={deskSidebar}
        onClose={() => setMobileSidebar(false)}
        chats={chatList}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={() => setActiveId(null)}
        onRename={(id, t) => patchChat(id, (c) => ({ ...c, title: t }))}
        onDelete={deleteChat}
        onSettings={() => setSettingsOpen(true)}
        hasKey={!!settings.apiKey}
      />

      <main ref={mainRef} className="flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <header className="flex h-14 shrink-0 items-center gap-1 px-2.5">
          <button
            onClick={() => {
              if (window.innerWidth < 768) setMobileSidebar(true);
              else setDeskSidebar((v) => !v);
            }}
            title="Toggle sidebar"
            className="rounded-lg p-2 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100"
          >
            <PanelLeft size={17} />
          </button>

          <ModelPicker
            current={settings.model}
            models={mergedModels}
            updatedAt={modelsAt}
            loading={modelsLoading}
            error={modelsError}
            onSelect={(id) => setSettings((s) => ({ ...s, model: id }))}
            onRefresh={refreshModels}
          />

          <div className="mx-2 hidden h-5 w-px bg-white/10 sm:block" />

          <div className="flex items-center rounded-full bg-white/5 p-1">
            <button
              onClick={() => switchMode("chat")}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium transition-all ${
                mode === "chat"
                  ? "bg-ink-100 text-ink-900"
                  : "text-ink-300 hover:text-ink-100"
              }`}
            >
              <MessageSquare size={13} /> Chat
            </button>
            <button
              onClick={() => switchMode("build")}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium transition-all ${
                mode === "build"
                  ? "bg-ink-100 text-ink-900"
                  : "text-ink-300 hover:text-ink-100"
              }`}
            >
              <Code2 size={13} /> Build
            </button>
          </div>

          <div className="flex-1" />

          <button
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            className="relative rounded-lg p-2 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100"
          >
            <SettingsIcon size={17} />
            <span
              className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${
                settings.apiKey ? "bg-ok" : "bg-warn"
              }`}
            />
          </button>
        </header>

        {/* workspace */}
        <div
          className="flex min-h-0 flex-1 flex-col md:flex-row"
          style={{ "--ide": `${idePct}%` } as React.CSSProperties}
        >
          {/* chat column — fills everything unless the sandbox is open */}
          <section
            className={`flex min-h-0 min-w-0 flex-1 flex-col transition-[width] duration-300 ease-smooth md:flex-none md:items-stretch ${
              showIde ? "md:[width:calc(100%-var(--ide)-4px)]" : "md:w-full"
            }`}
          >
            {isEmpty ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 pb-4">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-white/15 text-ink-100">
                  <Logo size={26} />
                </div>
                <h1 className="mb-6 text-center text-[22px] font-semibold tracking-tight">
                  {mode === "build" ? "What do you want to build?" : "What can I help with?"}
                </h1>

                {!settings.apiKey && <KeyCard onSave={saveKey} />}

                <div className="w-full max-w-3xl">
                  <Composer
                    mode={mode}
                    streaming={!!streamingId}
                    searchOn={searchOn}
                    onToggleSearch={() => setSearchOn((v) => !v)}
                    onSend={send}
                    onStop={stop}
                    onAttachToWorkspace={attachToWorkspace}
                    hasKey={!!settings.apiKey}
                    onNeedKey={() => setSettingsOpen(true)}
                  />
                </div>

                <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
                  {(mode === "build" ? BUILD_SUGGESTIONS : CHAT_SUGGESTIONS).map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s, [])}
                      className="rounded-full border border-white/10 bg-ink-750 px-3.5 py-2 text-[13px] text-ink-200 transition-all hover:-translate-y-0.5 hover:border-white/25 hover:bg-ink-700"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <ChatView
                  chat={active}
                  streamingId={streamingId}
                  onRegenerate={regenerate}
                  onAutoRetry={autoRetry}
                  onOpenFile={(p) => setFocusFile({ path: p, n: Date.now() })}
                  toast={toast}
                />
                <div className="shrink-0 px-4 pb-3 md:px-6">
                  <div className="mx-auto max-w-3xl">
                    <Composer
                      mode={active.mode}
                      streaming={!!streamingId}
                      searchOn={searchOn}
                      onToggleSearch={() => setSearchOn((v) => !v)}
                      onSend={send}
                      onStop={stop}
                      onAttachToWorkspace={attachToWorkspace}
                      hasKey={!!settings.apiKey}
                      onNeedKey={() => setSettingsOpen(true)}
                    />
                  </div>
                </div>
              </>
            )}
          </section>

          {/* IDE column */}
          {showIde && active && (
            <>
              <div
                onPointerDown={(e) => {
                  dragRef.current = true;
                  (e.target as HTMLElement).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current || !mainRef.current) return;
                  const r = mainRef.current.getBoundingClientRect();
                  const pct = ((r.right - e.clientX) / r.width) * 100;
                  setIdePct(Math.min(75, Math.max(35, pct)));
                }}
                onPointerUp={() => (dragRef.current = false)}
                className="anim-fade hidden w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-link/50 md:block"
                style={{ touchAction: "none" }}
              />
              <section className="anim-slidein-right h-[45%] min-w-0 shrink-0 border-t border-white/10 md:h-auto md:border-l md:border-t-0 md:[width:var(--ide)]">
                <BuildIDE
                  chat={active}
                  streaming={!!streamingId}
                  pendingFile={pendingFilePath}
                  focusFile={focusFile}
                  onEditFile={(path, content) =>
                    patchChat(active.id, (c) => ({
                      ...c,
                      files: {
                        ...c.files,
                        [path]: { ...c.files[path], content, updatedAt: Date.now() },
                      },
                    }))
                  }
                  onAddFile={(path) => {
                    const clean = path.replace(/^\.\//, "").trim();
                    if (!clean) return;
                    patchChat(active.id, (c) => ({
                      ...c,
                      files: {
                        ...c.files,
                        [clean]: {
                          path: clean,
                          lang: langFromPath(clean),
                          content: "",
                          updatedAt: Date.now(),
                        },
                      },
                    }));
                    toast(`Created ${clean}`);
                  }}
                  onDeleteFile={(path) => {
                    patchChat(active.id, (c) => {
                      const files = { ...c.files };
                      delete files[path];
                      return { ...c, files };
                    });
                    toast(`Deleted ${path}`);
                  }}
                  onQuickStart={(p) => send(p, [])}
                />
              </section>
            </>
          )}
        </div>
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={settings.apiKey}
        onSaveKey={saveKey}
        onClearAll={() => {
          setChats({});
          setActiveId(null);
          toast("All conversations cleared");
        }}
        modelsCount={models.length}
      />

      {/* toasts */}
      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 space-y-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="anim-rise rounded-xl border border-white/10 bg-ink-700 px-4 py-2.5 text-sm text-ink-100 shadow-2xl"
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function KeyCard({ onSave }: { onSave: (k: string) => void }) {
  const [key, setKey] = useState("");
  return (
    <div className="anim-rise mb-6 w-full max-w-md rounded-2xl border border-white/10 bg-ink-700/70 p-5">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink-100">
        <KeyRound size={15} className="text-link" /> Connect your Groq API key
      </div>
      <p className="mb-3 text-xs leading-5 text-ink-400">
        This app runs entirely in your browser and talks directly to Groq's API —
        free keys at{" "}
        <a
          href="https://console.groq.com/keys"
          target="_blank"
          rel="noreferrer"
          className="text-link hover:underline"
        >
          console.groq.com/keys
        </a>
        .
      </p>
      <div className="flex gap-2">
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && key.trim()) onSave(key.trim());
          }}
          placeholder="gsk_…"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-xl bg-ink-900 px-3 py-2 font-mono text-sm text-ink-100 ring-1 ring-white/10 placeholder:text-ink-500 focus:ring-link/60"
        />
        <button
          onClick={() => key.trim() && onSave(key.trim())}
          disabled={!key.trim()}
          className="rounded-xl bg-ink-100 px-4 py-2 text-sm font-semibold text-ink-900 transition-transform hover:scale-[1.03] active:scale-95 disabled:opacity-40"
        >
          Save
        </button>
      </div>
    </div>
  );
}
