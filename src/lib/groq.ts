import type { ModelInfo, Source } from "./store";
import { searchGuidance } from "./store";

const API = "https://api.groq.com/openai/v1";

export type ErrorKind = "auth" | "size" | "rate" | "other";

export class ApiError extends Error {
  status: number;
  kind: ErrorKind;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.kind =
      status === 401 || status === 403
        ? "auth"
        : status === 413 || status === 400
          ? "size"
          : status === 429
            ? "rate"
            : "other";
  }
}

async function readError(res: Response): Promise<never> {
  let msg = `Groq responded ${res.status} ${res.statusText}`.trim();
  try {
    const j = await res.json();
    msg = j?.error?.message || msg;
  } catch {
    /* keep default */
  }
  if (res.status === 413)
    msg = "Request Entity Too Large — the request exceeded this model's limits.";
  throw new ApiError(res.status, msg);
}

export async function fetchModels(apiKey: string): Promise<ModelInfo[]> {
  const res = await fetch(`${API}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) await readError(res);
  const j = await res.json();
  const all = (j.data || []) as ModelInfo[];
  return all.filter(
    (m) => !/^(whisper|tts|distil|playai|parakeet|allam|faster)/i.test(m.id)
  );
}

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ContentPart[];
}

export interface StreamOpts {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onSources: (sources: Source[]) => void;
  onReasoning?: (text: string) => void;
}

/** Recursively pull `search_results` out of any chunk shape Groq sends. */
function collectSearchResults(node: unknown, out: Source[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectSearchResults(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  for (const [key, value] of Object.entries(obj)) {
    if (key === "search_results") {
      const list = Array.isArray(value)
        ? value
        : Array.isArray((value as { results?: unknown[] })?.results)
          ? (value as { results: unknown[] }).results
          : [];
      for (const r of list as Record<string, unknown>[]) {
        if (r && typeof r === "object" && r.url) {
          out.push({
            title: String(r.title || r.url),
            url: String(r.url),
            snippet: r.content ? String(r.content) : undefined,
          });
        }
      }
    } else {
      collectSearchResults(value, out);
    }
  }
}

export async function streamChat(opts: StreamOpts): Promise<void> {
  const { apiKey, model, messages, signal, onDelta, onSources } = opts;
  const body: Record<string, unknown> = {
    model,
    messages,
    stream: true,
    temperature: 0.7,
  };

  const res = await fetch(`${API}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) await readError(res);
  if (!res.body) throw new Error("No response stream");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sentSources = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      let chunk: unknown;
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      const delta = (
        chunk as {
          choices?: {
            delta?: { content?: string; reasoning?: string; reasoning_content?: string };
          }[];
        }
      )?.choices?.[0]?.delta;
      if (delta?.reasoning) opts.onReasoning?.(delta.reasoning);
      else if (delta?.reasoning_content) opts.onReasoning?.(delta.reasoning_content);
      if (delta?.content) onDelta(delta.content);
      if (!sentSources) {
        const found: Source[] = [];
        collectSearchResults(chunk, found);
        if (found.length) {
          sentSources = true;
          onSources(found);
        }
      }
    }
  }
}

/** Boost recency-sensitive queries so search engines return current results. */
function boostQuery(query: string): string {
  const now = new Date();
  const recency =
    /\b(latest|newest|recent|recently|today|tonight|current(ly)?|now|this (week|month|year)|just (released|announced|dropped)|update[d]?s?|news|release[d]?|announce[d]?|price|score|standings?|weather)\b/i.test(
      query
    );
  if (!recency) return query;
  const month = now.toLocaleString("en-US", { month: "long" });
  return `${query} ${month} ${now.getFullYear()}`;
}

async function wikipediaSearch(query: string): Promise<Source[]> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        boostQuery(query)
      )}&format=json&origin=*&srlimit=4&srsort=relevance`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const j = await res.json();
    const items = (j?.query?.search || []) as { title: string; snippet: string }[];
    return items.map((s) => ({
      title: s.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, "_"))}`,
      snippet: s.snippet.replace(/<[^>]+>/g, ""),
    }));
  } catch {
    return [];
  }
}

async function duckDuckGoSearch(query: string): Promise<Source[]> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const res = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(boostQuery(query))}&format=json&no_html=1&t=chatapp`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const j = await res.json();
    const out: Source[] = [];
    if (j?.AbstractText && j?.AbstractURL) {
      out.push({ title: j.Heading || j.AbstractSource || "Result", url: j.AbstractURL, snippet: j.AbstractText });
    }
    const flat: { Text?: string; FirstURL?: string; Topics?: unknown[] }[] = [];
    const push = (t: unknown) => {
      if (!t || typeof t !== "object") return;
      const o = t as { Text?: string; FirstURL?: string; Topics?: unknown[] };
      if (o.FirstURL && o.Text) flat.push(o);
      if (Array.isArray(o.Topics)) o.Topics.forEach(push);
    };
    (j?.RelatedTopics || []).forEach(push);
    (j?.Results || []).forEach(push);
    for (const t of flat.slice(0, 4)) {
      if (t.FirstURL && t.Text) out.push({ title: t.Text.split(" - ")[0], url: t.FirstURL, snippet: t.Text });
    }
    return out;
  } catch {
    return [];
  }
}

/** CORS-friendly live web search used for non-compound models. */
export async function webFallbackSearch(query: string): Promise<Source[]> {
  const [wiki, ddg] = await Promise.all([
    wikipediaSearch(query),
    duckDuckGoSearch(query),
  ]);
  const seen = new Set<string>();
  return [...ddg, ...wiki].filter((s) => {
    if (seen.has(s.url)) return false;
    seen.add(s.url);
    return true;
  }).slice(0, 8);
}

export { searchGuidance };
