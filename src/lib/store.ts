export type Mode = "chat" | "build";

export interface Source {
  title: string;
  url: string;
  snippet?: string;
}

export interface ImageRef {
  name: string;
  url: string;
}

export interface MsgMeta {
  model: string;
  secs: number;
  tokens: number;
}

export interface StepItem {
  label: string;
  done: boolean;
}

export interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  model?: string;
  sources?: Source[];
  images?: ImageRef[];
  files?: string[];
  meta?: MsgMeta;
  error?: string;
  errorKind?: string;
  suggestedModel?: string;
  stopped?: boolean;
  searched?: boolean;
  /** Live agent checklist (build mode) */
  steps?: StepItem[];
  /** Reasoning trace streamed by thinking models */
  thinking?: string;
  /** Milliseconds spent before the first visible token */
  thinkMs?: number;
}

export interface VFile {
  path: string;
  lang: string;
  content: string;
  updatedAt: number;
}

export interface Version {
  id: string;
  n: number;
  label: string;
  ts: number;
  files: Record<string, VFile>;
}

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: Mode;
  messages: Msg[];
  files: Record<string, VFile>;
  versions: Version[];
  activeVersion: string | null;
}

export interface Settings {
  apiKey: string;
  model: string;
}

export interface ModelInfo {
  id: string;
  created?: number;
  owned_by?: string;
  context_window?: number;
  max_completion_tokens?: number;
}

export interface ModelOption extends ModelInfo {
  search?: boolean;
  blurb: string;
  /** Approximate on-demand requests-per-day ceiling */
  rpd?: number;
}

/** Curated roster, balanced between daily quota (RPD) and reasoning depth. */
export const PINNED_MODELS: ModelOption[] = [
  {
    id: "groq/compound",
    blurb: "Reasoning system · native live web search",
    search: true,
    rpd: 1000,
    context_window: 131072,
  },
  {
    id: "groq/compound-mini",
    blurb: "Fast compound · native live web search",
    search: true,
    rpd: 1000,
    context_window: 131072,
  },
  {
    id: "meta-llama/llama-3.3-70b-versatile",
    blurb: "Balanced reasoning · highest daily quota",
    rpd: 14400,
    context_window: 131072,
  },
  {
    id: "openai/gpt-oss-120b",
    blurb: "Flagship open-weight · dense programming",
    rpd: 1000,
    context_window: 131072,
  },
  {
    id: "qwen/qwen3-32b",
    blurb: "Sharp coder · heavy-compute tier",
    rpd: 1000,
    context_window: 131072,
  },
  {
    id: "meta-llama/llama-4-maverick-17b-128e-instruct",
    blurb: "Vision · reads images and screenshots",
    rpd: 1000,
    context_window: 131072,
  },
  {
    id: "meta-llama/llama-3.1-8b-instant",
    blurb: "Fastest responses · highest quota",
    rpd: 14400,
    context_window: 131072,
  },
];

export function fmtRpd(n?: number): string {
  if (!n) return "—";
  return n >= 1000 ? `${(n / 1000).toLocaleString()}K req/day` : `${n} req/day`;
}

export const AUTO_MODEL: ModelOption = {
  id: "auto",
  blurb: "Routes to the best live model · auto-switches on errors",
  search: true,
  context_window: 131072,
};

export const SIZE_FALLBACKS = [
  "meta-llama/llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "llama-3.1-8b-instant",
];

export const VISION_FALLBACKS = [
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "llama-3.2-90b-vision-preview",
  "llama-3.2-11b-vision-preview",
];

export function isCompound(model: string): boolean {
  return model.startsWith("groq/compound");
}

export function isVisionModel(id: string): boolean {
  return /vision|llama-4/i.test(id);
}

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / unavailable */
  }
}

export const KEYS = {
  chats: "chatgpt.chats.v2",
  active: "chatgpt.active.v2",
  settings: "chatgpt.settings.v2",
  models: "chatgpt.models.v2",
};

export function timeAgo(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function shortModel(id: string): string {
  if (id === "auto") return "Auto";
  return id.replace(/^(meta-llama|mistralai)\//, "");
}

export function estimateTokens(s: string): number {
  return Math.max(1, Math.round(s.length / 4));
}

export function groupChats(list: Chat[]): { label: string; items: Chat[] }[] {
  const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const buckets: Record<string, Chat[]> = {
    Today: [],
    Yesterday: [],
    "Previous 7 days": [],
    "Previous 30 days": [],
    Older: [],
  };
  for (const c of sorted) {
    const t = c.updatedAt;
    if (t >= startToday) buckets.Today.push(c);
    else if (t >= startToday - 864e5) buckets.Yesterday.push(c);
    else if (t >= startToday - 7 * 864e5) buckets["Previous 7 days"].push(c);
    else if (t >= startToday - 30 * 864e5) buckets["Previous 30 days"].push(c);
    else buckets.Older.push(c);
  }
  return Object.entries(buckets)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}

export function chatSystemPrompt(now = new Date()): string {
  return `You are ChatGPT, a large language model and helpful assistant. Be concise for simple questions, thorough when it helps. Format answers in Markdown (headings, lists, tables, and fenced code blocks with language tags). Today's date is ${now.toDateString()}.`;
}

/** Pushes the model hard toward trusting fresh results over training memory. */
export function searchGuidance(now = new Date()): string {
  return [
    `The current date and time is ${now.toString()}.`,
    "For anything about recent events, releases, versions, prices, scores, people, or anything the user frames as 'latest / newest / current / today / this week' — your training data is STALE. You MUST rely on the live web results provided, not on memory.",
    "When live results name a model, product, version or fact that differs from what you remember, the live results are correct — use them and cite them.",
    "Never invent or guess names of new models, versions or products. If the provided results do not contain the answer, say the live results don't cover it instead of guessing.",
  ].join(" ");
}

export function liveSearchPrompt(sources: Source[]): string {
  const ctx = sources
    .map((s, i) => `[${i + 1}] ${s.title}\n${s.url}\n${(s.snippet || "").slice(0, 600)}`)
    .join("\n\n");
  return `LIVE WEB SEARCH RESULTS — retrieved moments ago (${new Date().toLocaleString()}):\n\n${ctx}\n\n${searchGuidance()}\nAnswer using these results and cite them inline as [1], [2]… with Markdown links.`;
}

export function buildSystemPrompt(): string {
  return [
    "You are an expert full-stack engineer inside a browser code sandbox. The user describes an app; you produce a complete, runnable multi-file project.",
    "OUTPUT FORMAT — follow exactly, this is non-negotiable:",
    "- Your reply consists of fenced code blocks and NOTHING else. Start with the very first file block immediately — no greetings, no plans, no announcements like 'I will now create…', no bullet lists, no closing summary.",
    "- Every block's info string MUST be `language:path`, e.g. ```html:index.html, ```ts:src/app.ts, ```tsx:src/App.tsx, ```css:src/styles.css, ```svg:public/logo.svg.",
    "- A planning step happens silently before you write — never narrate it.",
    "PROJECT STRUCTURE (like a modern agent scaffold):",
    "- index.html at the root is the entry point.",
    "- Put styles and logic modules in src/ — use ES module import/export between files; relative imports resolve automatically.",
    "- Put static assets (svg, images, fonts, json data) in public/ and reference them as `/name.ext` or `public/name.ext` — the sandbox serves them automatically.",
    "- TypeScript is fully supported: .ts, .tsx and .jsx files are transpiled on the fly. For rich UIs use React via CDN — just write `import React from \"react\"` and `import { createRoot } from \"react-dom/client\"` in .tsx files; React 18 is wired up automatically. Otherwise plain vanilla JS modules are great too.",
    "- Never use npm installs, bundlers, or build steps. Only browser-runnable code + CDN scripts.",
    "- Write COMPLETE file contents — no placeholders, no omitted sections, no '// rest of code'.",
    "- Make it polished: real typography, spacing, color, responsive layout, working interactions and visible feedback.",
  ].join("\n");
}

export const BUILD_PREFS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3-32b",
  "meta-llama/llama-3.3-70b-versatile",
  "groq/compound",
];

export function resolveModel(
  settingModel: string,
  models: ModelInfo[],
  opts: { searchOn: boolean; hasImages: boolean; mode?: Mode }
): string {
  if (opts.hasImages) {
    const vision = models
      .filter((m) => isVisionModel(m.id))
      .sort((a, b) => (b.context_window || 0) - (a.context_window || 0));
    if (vision.length) return vision[0].id;
    return VISION_FALLBACKS[0];
  }
  if (settingModel !== "auto") return settingModel;
  const has = (id: string) => models.some((m) => m.id === id);

  // Build mode: prefer the dense-programming specialists, then the workhorse.
  if (opts.mode === "build") {
    for (const id of BUILD_PREFS) if (has(id)) return id;
  }

  if (opts.searchOn) {
    if (has("groq/compound")) return "groq/compound";
    if (has("meta-llama/llama-3.3-70b-versatile"))
      return "meta-llama/llama-3.3-70b-versatile";
  }
  if (has("meta-llama/llama-3.3-70b-versatile"))
    return "meta-llama/llama-3.3-70b-versatile";
  const byCtx = [...models]
    .filter((m) => !isVisionModel(m.id))
    .sort((a, b) => (b.context_window || 0) - (a.context_window || 0));
  return byCtx[0]?.id || "groq/compound";
}

export function nextFallback(model: string, models: ModelInfo[]): string | null {
  for (const cand of SIZE_FALLBACKS) {
    if (cand !== model && models.some((m) => m.id === cand)) return cand;
  }
  const byCtx = [...models]
    .filter((m) => m.id !== model && !isCompound(m.id))
    .sort((a, b) => (b.context_window || 0) - (a.context_window || 0));
  return byCtx[0]?.id ?? null;
}
