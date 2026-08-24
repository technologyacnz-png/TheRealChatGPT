export type Mode = "chat" | "build";

export type ErrorKind = "auth" | "rate" | "size" | "network" | "other";

export interface Source {
  title: string;
  url: string;
  snippet?: string;
}

export interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  model?: string;
  sources?: Source[];
  files?: string[];
  error?: string;
  errorKind?: ErrorKind;
  suggestedModel?: string;
  stopped?: boolean;
  searched?: boolean;
}

export interface VFile {
  path: string;
  lang: string;
  content: string;
  updatedAt: number;
}

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: Mode;
  messages: Msg[];
  files: Record<string, VFile>;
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
}

/** "Auto" intelligently routes each request to the best live Groq model. */
export const AUTO_MODEL: ModelOption = {
  id: "auto",
  blurb: "Smart routing · live web search · auto-switches on errors",
  search: true,
};

/** Compound systems always exist on Groq and carry native live web search. */
export const PINNED_MODELS: ModelOption[] = [
  {
    id: "groq/compound",
    blurb: "Reasoning system · live web search",
    search: true,
    context_window: 131072,
  },
  {
    id: "groq/compound-mini",
    blurb: "Fast compound · live web search",
    search: true,
    context_window: 131072,
  },
];

export function isCompound(model: string): boolean {
  return model.startsWith("groq/compound");
}

/** Resolve "auto" to the best live model: compound → versatile → largest context. */
export function resolveModel(requested: string, live: ModelInfo[]): string {
  if (requested !== "auto") return requested;
  const ids = new Set(live.map((m) => m.id));
  for (const p of ["groq/compound", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"]) {
    if (ids.has(p)) return p;
  }
  const biggest = [...live].sort(
    (a, b) => (b.context_window || 0) - (a.context_window || 0)
  )[0];
  return biggest?.id || "groq/compound";
}

/** Pick a model to auto-switch to after a failure on `current`. */
export function nextFallback(
  current: string,
  live: ModelInfo[],
  kind: ErrorKind
): string | null {
  const others = live.filter((m) => m.id !== current);
  if (kind === "rate") {
    const small = live.find((m) => /8b|mini|small|1b/.test(m.id) && m.id !== current);
    if (small) return small.id;
  }
  if (kind === "size") {
    const ctx = live.find((m) => m.id === current)?.context_window ?? 131072;
    const larger = others
      .filter((m) => (m.context_window || 0) > ctx)
      .sort((a, b) => (b.context_window || 0) - (a.context_window || 0));
    if (larger.length) return larger[0].id;
  }
  const prefs = ["groq/compound", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
  for (const p of prefs) {
    if (others.some((m) => m.id === p)) return p;
  }
  const biggest = [...others].sort(
    (a, b) => (b.context_window || 0) - (a.context_window || 0)
  )[0];
  return biggest?.id || null;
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
  chats: "chatgpt.chats.v1",
  active: "chatgpt.active.v1",
  settings: "chatgpt.settings.v1",
  models: "chatgpt.models.v1",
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
  return id.replace(/^(meta-llama|mistralai)\//, "");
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

export function liveSearchPrompt(sources: Source[]): string {
  const ctx = sources
    .map((s, i) => `[${i + 1}] ${s.title}\n${s.url}\n${(s.snippet || "").slice(0, 600)}`)
    .join("\n\n");
  return `LIVE WEB SEARCH RESULTS — retrieved moments ago (${new Date().toLocaleString()}):\n\n${ctx}\n\nAnswer using these up-to-date results and cite sources inline with Markdown links.`;
}

export function buildSystemPrompt(): string {
  return [
    "You are an expert full-stack engineer working inside a browser code sandbox (Replit-style). The user describes an app and you produce complete, runnable files.",
    "RULES:",
    "- Emit every file as a fenced code block whose info string is `language:path`, e.g. ```html:index.html or ```js:app.js or ```css:styles.css.",
    "- Use only vanilla HTML/CSS/JS or CDN scripts — never npm imports, never a build step.",
    "- Prefer ONE self-contained index.html (with <style> and <script> inline) unless splitting clearly helps. When splitting, reference files with relative paths from index.html.",
    "- Always write full file contents — no placeholders, no 'rest of code here'.",
    "- Make it polished: real styling, responsive layout, working interactions and feedback.",
    "- Keep prose between code blocks to one short line.",
  ].join("\n");
}
