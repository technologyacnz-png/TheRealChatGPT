import type { VFile } from "./store";

export interface ParsedFile {
  path: string;
  lang: string;
  content: string;
}

export interface PendingFile {
  path: string;
  lang: string;
  partial: string;
}

const normPath = (p: string) =>
  p
    .trim()
    .replace(/^\.\//, "")
    .replace(/^\/+/, "")
    .replace(/["'`]/g, "")
    .trim();

const BLOCK_RE = /```([A-Za-z0-9+#.-]+):([^\n`]+)\n([\s\S]*?)```/g;

/** Extract completed `lang:path` fenced files plus the block still being written. */
export function parseCodeFiles(md: string): {
  files: ParsedFile[];
  pending: PendingFile | null;
} {
  const files: ParsedFile[] = [];
  BLOCK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  let lastEnd = 0;
  while ((m = BLOCK_RE.exec(md))) {
    files.push({
      path: normPath(m[2]),
      lang: m[1].toLowerCase(),
      content: m[3].replace(/\n$/, ""),
    });
    lastEnd = BLOCK_RE.lastIndex;
  }
  let pending: PendingFile | null = null;
  const rest = md.slice(lastEnd);
  const open = rest.lastIndexOf("```");
  if (open !== -1) {
    const hm = /^([A-Za-z0-9+#.-]+):([^\n`]+)\n([\s\S]*)$/.exec(rest.slice(open + 3));
    if (hm) {
      pending = { path: normPath(hm[2]), lang: hm[1].toLowerCase(), partial: hm[3] };
    }
  }
  return { files, pending };
}

export function langFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    html: "html",
    htm: "html",
    css: "css",
    js: "javascript",
    mjs: "javascript",
    jsx: "jsx",
    ts: "typescript",
    tsx: "tsx",
    json: "json",
    py: "python",
    md: "markdown",
    sh: "bash",
    svg: "html",
    txt: "plaintext",
  };
  return map[ext] || "plaintext";
}

export function monacoLang(path: string): string {
  const lang = langFromPath(path);
  const map: Record<string, string> = {
    html: "html",
    css: "css",
    javascript: "javascript",
    jsx: "javascript",
    typescript: "typescript",
    tsx: "typescript",
    json: "json",
    python: "python",
    markdown: "markdown",
    bash: "shell",
    plaintext: "plaintext",
  };
  return map[lang] || "plaintext";
}

function resolvePath(from: string, spec: string): string {
  const base = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
  const parts = (base + spec).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "." || part === "") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

const CONSOLE_HOOK = `<script>(function(){function fmt(v){try{if(v instanceof Error)return v.message;if(typeof v==="object")return JSON.stringify(v);return String(v)}catch(e){return String(v)}}function send(level,args){try{parent.postMessage({__sbx:true,level:level,text:args.map(fmt).join(" ")},"*")}catch(e){}}["log","warn","error","info"].forEach(function(k){var o=console[k];console[k]=function(){send(k,Array.prototype.slice.call(arguments));if(o)o.apply(console,arguments)}});window.addEventListener("error",function(e){send("error",[e.message+(e.lineno?" @ line "+e.lineno:"")])});window.addEventListener("unhandledrejection",function(e){send("error",["Unhandled promise rejection: "+fmt(e.reason)])})})();<\/script>`;

/** Bundle the virtual file system into a single runnable HTML document. */
export function buildPreview(files: Record<string, VFile>): {
  html: string;
  warnings: string[];
} {
  const warnings: string[] = [];
  const entries = Object.values(files);
  const entry =
    files["index.html"] || entries.find((f) => /\.html?$/i.test(f.path)) || null;
  const entryPath = entry ? entry.path : "index.html";

  // data: URL module graph for ES-module scripts (works in sandboxed iframes)
  const dataUrls = new Map<string, string>();
  const dataFor = (path: string): string => {
    const cached = dataUrls.get(path);
    if (cached) return cached;
    const file = files[path];
    if (!file) return "";
    dataUrls.set(path, "about:blank#pending");
    const code = file.content.replace(
      /(from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g,
      (_full, pre: string, spec: string) => {
        const dep = resolvePath(path, spec);
        const depWithExt = files[dep] ? dep : `${dep}.js`;
        if (files[depWithExt]) return `${pre}'${dataFor(depWithExt)}'`;
        warnings.push(`Unresolved import "${spec}" in ${path}`);
        return `${pre}'${spec}'`;
      }
    );
    const url =
      "data:text/javascript;charset=utf-8," + encodeURIComponent(code);
    dataUrls.set(path, url);
    return url;
  };

  let html: string;
  if (entry) {
    html = entry.content;
    html = html.replace(
      /<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi,
      (full, href: string) => {
        const p = resolvePath(entryPath, href);
        const f = files[p];
        return f ? `<style>\n${f.content}\n</style>` : full;
      }
    );
    html = html.replace(
      /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
      (full, pre: string, src: string, post: string) => {
        const p = resolvePath(entryPath, src);
        const f = files[p];
        if (!f) return full;
        const isModule =
          /type\s*=\s*["']module["']/i.test(pre + post) || /\.mjs$/i.test(src);
        if (isModule) {
          const url = dataFor(p);
          return url ? `<script type="module" src="${url}"></script>` : full;
        }
        return `<script>\n${f.content}\n<\/script>`;
      }
    );
  } else {
    if (!entries.length) return { html: "", warnings };
    warnings.push("No index.html found — generated a shell page.");
    const css = entries.filter((f) => f.lang === "css" || /\.css$/i.test(f.path));
    const js = entries.filter(
      (f) =>
        f.lang === "javascript" || f.lang === "jsx" || /\.m?js$/i.test(f.path)
    );
    const styleTags = css.map((f) => `<style>\n${f.content}\n</style>`).join("\n");
    const scriptTags = js
      .map((f) =>
        /\bimport\s|\bexport\s/.test(f.content)
          ? `<script type="module" src="${dataFor(f.path)}"></script>`
          : `<script>\n${f.content}\n<\/script>`
      )
      .join("\n");
    html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styleTags}</head><body>${scriptTags}</body></html>`;
  }

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>${CONSOLE_HOOK}`);
  } else {
    html = CONSOLE_HOOK + html;
  }
  return { html, warnings };
}
