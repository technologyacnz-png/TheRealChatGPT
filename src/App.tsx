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
import {
  ApiError,
  fetchModels,
  searchGuidance,
  streamChat,
  webFallbackSearch,
} from "./lib/groq";
import type { ChatMessage, ContentPart, ErrorKind } from "./lib/groq";
import { langFromPath, parseCodeFiles, stripCodeFences } from "./lib/files";
import {
  AUTO_MODEL,
  KEYS,
  PINNED_MODELS,
  buildSystemPrompt,
  chatSystemPrompt,
  estimateTokens,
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
  ImageRef,
  Mode,
  ModelInfo,
  ModelOption,
  Msg,
  Settings,
  Source,
  StepItem,
  VFile,
  Version,
} from "./lib/store";

const CHAT_SUGGESTIONS = [
  "Search the web for today's top AI news",
  "What are the latest Claude and GPT model releases?",
  "Explain how Groq's LPU inference works",
  "Plan a 3-day trip to Tokyo on a budget",
];

const BUILD_SUGGESTIONS = [
  "Build a pomodoro timer with session stats",
  "Make a landing page for a specialty coffee roastery",
  "Create a playable snake game with high-score tracking",
  "Build a React todo app in TSX with dark mode",
];

const cloneFiles = (f: Record<string, VFile>) =>
  JSON.parse(JSON.stringify(f)) as Record<string, VFile>;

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
    const c = load<{ at: number; data: ModelInfo[] }>(KEYS.models, { at: 0, data: [] });
    return c.data || [];
  });
  const [modelsAt, setModelsAt] = useState<number | null>(() => {
    const c = load<{ at: number; data: ModelInfo[] }>(KEYS.models, { at: 0, data: [] });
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
      versions: [],
      activeVersion: null,
    };
  }, []);

  /* ---------------- streaming core ---------------- */
  const runAssistant = useCallback(
    async (
      chatId: string,
      chatMode: Mode,
      history: ChatMessage[],
      images?: ImageRef[]
    ) => {
      const apiKey = settings.apiKey;
      if (!apiKey) return;

      const hasImages = !!images?.length;
      const model = resolveModel(settings.model, models, {
        searchOn: searchOn && !hasImages,
        hasImages,
        mode: chatMode,
      });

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
      const t0 = performance.now();
      let content = "";
      let sources: Source[] | undefined;
      let searched = false;
      const written = new Set<string>();
      let parseTimer: ReturnType<typeof setTimeout> | null = null;

      // reasoning trace + build checklist
      let thinking = "";
      let thinkTimer: ReturnType<typeof setTimeout> | null = null;
      let firstTokenAt: number | null = null;
      const steps: StepItem[] = [];
      const setSteps = (next: StepItem[]) => {
        const snap = next.map((s) => ({ ...s }));
        patchMsg(chatId, asstId, (m) => ({ ...m, steps: snap }));
      };
      const markDone = (label: string) => {
        const s = steps.find((x) => x.label === label && !x.done);
        if (s) s.done = true;
      };
      if (chatMode === "build") {
        steps.push({ label: "Reading your request", done: false });
        patchMsg(chatId, asstId, (m) => ({ ...m, steps: steps.map((s) => ({ ...s })) }));
      }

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
          markDone(`Writing ${f.path}`);
        }
        // advance the live checklist
        if (chatMode === "build") {
          if (pending) {
            const label = `Writing ${pending.path}`;
            if (!steps.some((s) => s.label === label)) {
              for (const s of steps) if (!s.done) s.done = true;
              steps.push({ label, done: false });
            }
          }
          setSteps(steps);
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

        if (hasImages) {
          sys.push({
            role: "system",
            content:
              "The user attached one or more images. Analyze them carefully and refer to specific details you can see.",
          });
        } else if (searchOn) {
          if (isCompound(model)) {
            searched = true; // native Groq web search runs server-side
            sys.push({
              role: "system",
              content:
                searchGuidance() +
                " Use your web search tool for any question about recent events, news, releases, versions, prices, scores or anything time-sensitive.",
            });
          } else {
            const lastUser =
              [...history].reverse().find((m) => m.role === "user")?.content || "";
            const query = typeof lastUser === "string" ? lastUser.slice(0, 300) : "";
            const hits = await webFallbackSearch(query);
            if (hits.length) {
              searched = true;
              sources = hits;
              sys.push({ role: "system", content: liveSearchPrompt(hits) });
            }
          }
        }

        await streamChat({
          apiKey,
          model,
          messages: [...sys, ...history],
          signal: abort.signal,
          onDelta: (t) => {
            if (firstTokenAt === null) {
              firstTokenAt = performance.now();
              if (chatMode === "build") {
                markDone("Reading your request");
                if (!steps.some((s) => s.label === "Planning project structure")) {
                  steps.push({ label: "Planning project structure", done: false });
                }
                setSteps(steps);
              }
            }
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
          onReasoning: (t) => {
            thinking += t;
            if (!thinkTimer) {
              thinkTimer = setTimeout(() => {
                thinkTimer = null;
                const snap = thinking;
                patchMsg(chatId, asstId, (m) => ({ ...m, thinking: snap }));
              }, 120);
            }
          },
          onSources: (s) => {
            sources = s;
            searched = true;
          },
        });

        if (chatMode === "build") {
          applyFiles();
          for (const s of steps) s.done = true;
          steps.push({
            label: written.size
              ? `Build complete · ${written.size} file${written.size === 1 ? "" : "s"} in sandbox`
              : "Finished",
            done: true,
          });
        }

        const secs = (performance.now() - t0) / 1000;
        const display =
          chatMode === "build"
            ? stripCodeFences(content) ||
              (written.size
                ? ""
                : "I couldn't produce the files — try describing the app in a bit more detail.")
            : content;

        patchMsg(chatId, asstId, (m) => ({
          ...m,
          content: display,
          sources,
          searched,
          model,
          meta: { model, secs, tokens: estimateTokens(content) },
          files: written.size ? [...written] : undefined,
          thinking: thinking || undefined,
          thinkMs: firstTokenAt !== null ? Math.round(firstTokenAt - t0) : undefined,
          steps: chatMode === "build" ? steps.map((s) => ({ ...s })) : undefined,
        }));

        // snapshot a new version in build mode
        if (chatMode === "build" && written.size) {
          const lastUserMsg = [...history]
            .reverse()
            .find((m) => m.role === "user");
          const label =
            typeof lastUserMsg?.content === "string"
              ? lastUserMsg.content.slice(0, 40)
              : "Build";
          patchChat(chatId, (c) => {
            const version: Version = {
              id: uid(),
              n: c.versions.length + 1,
              label,
              ts: Date.now(),
              files: cloneFiles(c.files),
            };
            return {
              ...c,
              versions: [...c.versions, version],
              activeVersion: version.id,
              updatedAt: Date.now(),
            };
          });
        } else {
          patchChat(chatId, (c) => ({ ...c, updatedAt: Date.now() }));
        }
      } catch (e) {
        const aborted = e instanceof Error && e.name === "AbortError";
        if (chatMode === "build" && content) applyFiles();
        const status = e instanceof ApiError ? e.status : 0;
        const kind: ErrorKind =
          e instanceof ApiError
            ? e.kind
            : e instanceof TypeError
              ? "other"
              : "other";
        const suggested =
          !aborted && kind !== "auth"
            ? (nextFallback(model, models) ??
              (isCompound(model) ? null : "groq/compound"))
            : undefined;
        patchMsg(chatId, asstId, (m) => ({
          ...m,
          content: chatMode === "build" ? stripCodeFences(content) : content,
          sources,
          searched,
          files: written.size ? [...written] : undefined,
          error: aborted
            ? undefined
            : e instanceof Error
              ? e.message
              : "Something went wrong",
          errorKind: aborted ? undefined : kind,
          suggestedModel: aborted ? undefined : suggested ?? undefined,
          stopped: aborted || undefined,
        }));
        if (!aborted) {
          if (kind === "auth") toast("Invalid API key — update it in Settings");
          else if (status === 429) toast("Rate limited by Groq — try again in a moment");
          else if (!content) toast("Request failed — try the suggested model");
        }
      } finally {
        if (parseTimer) clearTimeout(parseTimer);
        if (thinkTimer) clearTimeout(thinkTimer);
        setPendingFilePath(null);
        setStreamingId(null);
        abortRef.current = null;
      }
    },
    [models, patchChat, patchMsg, searchOn, settings.apiKey, settings.model, toast]
  );

  /* ---------------- actions ---------------- */
  const buildHistory = (
    msgs: Msg[],
    images?: ImageRef[]
  ): ChatMessage[] => {
    const base = msgs
      .filter((m) => !m.error && (m.content || m.images?.length))
      .map((m): ChatMessage => {
        if (m.role === "user" && m.images?.length) {
          const parts: ContentPart[] = [
            ...m.images.map(
              (img): ContentPart => ({
                type: "image_url",
                image_url: { url: img.url },
              })
            ),
            { type: "text", text: m.content || "What do you see in this image?" },
          ];
          return { role: "user", content: parts };
        }
        return { role: m.role, content: m.content };
      })
      .slice(-24);
    return base;
  };

  const send = (text: string, attachments: Attachment[]) => {
    if (streamingId) return;
    if (!settings.apiKey) {
      setSettingsOpen(true);
      toast("Add your Groq API key to start chatting");
      return;
    }
    const chatMode = active ? active.mode : pendingMode;
    const images: ImageRef[] = attachments
      .filter((a) => a.kind === "image" && a.dataUrl)
      .map((a) => ({ name: a.name, url: a.dataUrl! }));

    let prompt = text;
    if (chatMode === "chat") {
      const textFiles = attachments.filter((a) => a.kind === "text" && a.content);
      if (textFiles.length) {
        prompt +=
          (prompt ? "\n\n" : "") +
          textFiles
            .map(
              (a) =>
                `Attached file \`${a.name}\`:\n\`\`\`\n${(a.content || "").slice(0, 20000)}\n\`\`\``
            )
            .join("\n\n");
      }
    }

    const histBase = buildHistory(active?.messages || []);

    let chatId = active?.id;
    if (!chatId) {
      const c = createChat(chatMode);
      chatId = c.id;
      setChats((p) => ({ ...p, [c.id]: c }));
      setActiveId(c.id);
    }

    const wsFiles: Record<string, VFile> = {};
    if (chatMode === "build") {
      for (const a of attachments.filter((a) => a.kind === "text" && a.content)) {
        wsFiles[a.name] = {
          path: a.name,
          lang: langFromPath(a.name),
          content: a.content!,
          updatedAt: Date.now(),
        };
      }
    }

    const isFirst = (active?.messages.length ?? 0) === 0;
    const title = isFirst
      ? (text.trim() || (images.length ? images[0].name : "") || "New chat").slice(0, 48)
      : undefined;
    const userMsg: Msg = {
      id: uid(),
      role: "user",
      content: prompt,
      ts: Date.now(),
      images: images.length ? images : undefined,
    };
    const targetId = chatId;
    patchChat(targetId, (c) => ({
      ...c,
      title: title ?? c.title,
      updatedAt: Date.now(),
      files: { ...c.files, ...wsFiles },
      messages: [...c.messages, userMsg],
    }));
    if (Object.keys(wsFiles).length) {
      toast(`${Object.keys(wsFiles).length} file(s) added to workspace`);
    }

    const finalContent: string | ContentPart[] = images.length
      ? [
          ...images.map(
            (img): ContentPart => ({
              type: "image_url",
              image_url: { url: img.url },
            })
          ),
          { type: "text", text: prompt || "What do you see in this image?" },
        ]
      : prompt;

    runAssistant(
      targetId,
      chatMode,
      [...histBase, { role: "user", content: finalContent }],
      images
    );
  };

  const regenerate = () => {
    if (!active || streamingId || !settings.apiKey) return;
    const msgs = active.messages;
    let idx = msgs.length - 1;
    while (idx >= 0 && msgs[idx].role === "assistant") idx--;
    if (idx < 0) return;
    const kept = msgs.slice(0, idx + 1);
    patchChat(active.id, (c) => ({ ...c, messages: kept }));
    runAssistant(active.id, active.mode, buildHistory(kept));
  };

  const autoRetry = () => {
    if (!active || streamingId || !settings.apiKey) return;
    const msgs = active.messages;
    let ai = msgs.length - 1;
    while (ai >= 0 && msgs[ai].role === "assistant") ai--;
    if (ai < 0) return;
    const userMsg = msgs[ai];
    const kept = msgs.slice(0, ai);
    const fallback =
      msgs[msgs.length - 1].suggestedModel ||
      nextFallback(settings.model, models) ||
      (isCompound(settings.model) ? null : "groq/compound");
    if (!fallback) {
      regenerate();
      return;
    }
    if (settings.model === "auto") {
      setSettings((s) => ({ ...s, model: fallback }));
      toast(`Auto-switched model to ${fallback.replace(/^meta-llama\//, "")}`);
    }
    patchChat(active.id, (c) => ({ ...c, messages: kept }));
    const content: string | ContentPart[] = userMsg.images?.length
      ? [
          ...userMsg.images.map(
            (img): ContentPart => ({
              type: "image_url",
              image_url: { url: img.url },
            })
          ),
          { type: "text", text: userMsg.content || "What do you see in this image?" },
        ]
      : userMsg.content;
    runAssistant(
      active.id,
      active.mode,
      [...buildHistory(kept), { role: "user", content }],
      userMsg.images
    );
  };

  const stop = () => abortRef.current?.abort();

  const switchMode = (m: Mode) => {
    if (active?.mode === m) return;
    const candidates = chatList
      .filter((c) => c.mode === m)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    if (m === "build") {
      // always a fresh build thread (reuse an untouched empty one)
      const empty = candidates.find((c) => c.messages.length === 0);
      if (empty) {
        setActiveId(empty.id);
      } else {
        const c = createChat("build");
        setChats((p) => ({ ...p, [c.id]: c }));
        setActiveId(c.id);
      }
    } else {
      const withMsgs = candidates.find((c) => c.messages.length > 0);
      if (withMsgs) {
        setActiveId(withMsgs.id);
      } else {
        setActiveId(null);
        setPendingMode("chat");
      }
    }
  };

  const switchVersion = (versionId: string) => {
    if (!active) return;
    const v = active.versions.find((x) => x.id === versionId);
    if (!v) return;
    patchChat(active.id, (c) => ({
      ...c,
      files: cloneFiles(v.files),
      activeVersion: versionId,
    }));
  };

  const patchFiles = (chatId: string, fn: (f: Record<string, VFile>) => Record<string, VFile>) => {
    patchChat(chatId, (c) => {
      const files = fn(c.files);
      let versions = c.versions;
      if (c.activeVersion) {
        versions = c.versions.map((v) =>
          v.id === c.activeVersion ? { ...v, files: fn(cloneFiles(v.files)) } : v
        );
      }
      return { ...c, files, versions };
    });
  };

  const attachToWorkspace = (files: Attachment[]) => {
    const updates: Record<string, VFile> = {};
    for (const a of files.filter((x) => x.kind === "text" && x.content)) {
      updates[a.name] = {
        path: a.name,
        lang: langFromPath(a.name),
        content: a.content!,
        updatedAt: Date.now(),
      };
    }
    if (!Object.keys(updates).length) return;
    if (active && active.mode === "build") {
      patchChat(active.id, (c) => ({ ...c, files: { ...c.files, ...updates } }));
    } else {
      const c = createChat("build");
      c.files = updates;
      setChats((p) => ({ ...p, [c.id]: c }));
      setActiveId(c.id);
    }
    toast(`${Object.keys(updates).length} file(s) added to workspace`);
  };

  const exportChat = (id: string) => {
    const c = chats[id];
    if (!c) return;
    const lines = [`# ${c.title}`, `_${new Date(c.updatedAt).toLocaleString()}_`, ""];
    for (const m of c.messages) {
      lines.push(`## ${m.role === "user" ? "You" : "ChatGPT"}`, "", m.content || "", "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${c.title.replace(/[^\w\d-]+/g, "-").slice(0, 40) || "chat"}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast("Exported as Markdown");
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
        onExport={exportChat}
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
          {/* chat column — full width unless the sandbox is open */}
          <section
            className={`flex min-h-0 min-w-0 flex-1 flex-col transition-[width] duration-300 ease-smooth ${
              showIde
                ? "md:flex-none md:[width:calc(100%-var(--ide)-4px)]"
                : "md:w-full"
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
                    toast={toast}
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
                      toast={toast}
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
                className="hidden w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-link/50 md:block"
                style={{ touchAction: "none" }}
              />
              <section className="anim-slidein-right h-[45%] min-w-0 shrink-0 border-t border-white/10 md:h-auto md:border-l md:border-t-0 md:[width:var(--ide)]">
                <BuildIDE
                  chat={active}
                  streaming={!!streamingId}
                  pendingFile={pendingFilePath}
                  focusFile={focusFile}
                  onEditFile={(path, content) =>
                    patchFiles(active.id, (f) => ({
                      ...f,
                      [path]: { ...f[path], content, updatedAt: Date.now() },
                    }))
                  }
                  onAddFile={(path) => {
                    const clean = path.replace(/^\.\//, "").trim();
                    if (!clean) return;
                    patchFiles(active.id, (f) => ({
                      ...f,
                      [clean]: {
                        path: clean,
                        lang: langFromPath(clean),
                        content: "",
                        updatedAt: Date.now(),
                      },
                    }));
                    toast(`Created ${clean}`);
                  }}
                  onDeleteFile={(path) => {
                    patchFiles(active.id, (f) => {
                      const files = { ...f };
                      delete files[path];
                      return files;
                    });
                    toast(`Deleted ${path}`);
                  }}
                  onQuickStart={(p) => send(p, [])}
                  onSwitchVersion={switchVersion}
                  toast={toast}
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
