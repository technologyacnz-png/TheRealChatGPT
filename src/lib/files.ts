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

  // Safety net: if the model ignored the `lang:path` convention, rescue the
  // plain fenced blocks and map them to sensible project files so the build
  // still lands in the sandbox.
  if (files.length === 0 && !pending) {
    const plain = /```([A-Za-z0-9+#-]*)\n([\s\S]*?)```/g;
    let pm: RegExpExecArray | null;
    const taken = new Set<string>();
    const push = (path: string, lang: string, body: string) => {
      if (taken.has(path)) return;
      taken.add(path);
      files.push({ path, lang, content: body.replace(/\n$/, "") });
    };
    const jsBlocks: string[] = [];
    const cssBlocks: string[] = [];
    while ((pm = plain.exec(md))) {
      const lang = pm[1].toLowerCase();
      const body = pm[2];
      if (lang === "html" || lang === "htm" || /^\s*(<!doctype|<html)/i.test(body)) {
        push("index.html", "html", body);
      } else if (lang === "css" || /^\s*[.#@][^{]*\{[^}]*\}/.test(body)) {
        cssBlocks.push(body);
      } else if (
        lang === "js" ||
        lang === "javascript" ||
        /\b(const|let|var|function|import|document\.|addEventListener)\b/.test(body)
      ) {
        jsBlocks.push(body);
      }
    }
    cssBlocks.forEach((b, i) =>
      push(i === 0 ? "styles.css" : `styles-${i}.css`, "css", b)
    );
    jsBlocks.forEach((b, i) => push(i === 0 ? "app.js" : `app-${i}.js`, "javascript", b));

    // If there's JS/CSS but no HTML, generate a shell so it runs.
    if (files.length > 0 && !files.some((f) => f.path === "index.html")) {
      const cssTags = files
        .filter((f) => f.lang === "css")
        .map((f) => `<link rel="stylesheet" href="${f.path}">`)
        .join("\n");
      const jsTags = files
        .filter((f) => f.lang === "javascript")
        .map((f) => `<script src="${f.path}"></script>`)
        .join("\n");
      files.push({
        path: "index.html",
        lang: "html",
        content: `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n${cssTags}\n</head>\n<body>\n<div id="app"></div>\n${jsTags}\n</body>\n</html>`,
      });
    }
  }
  return { files, pending };
}

/** Remove fenced code blocks so build-mode chat stays prose-only. */
export function stripCodeFences(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, "")
    .replace(/```[^\n]*\n?/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
    svg: "svg",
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
    svg: "html",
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

/* ---------------- TypeScript / TSX transpilation ---------------- */

let tsPromise: Promise<any> | null = null;
function loadTs(): Promise<any> {
  if (!tsPromise) tsPromise = import("typescript");
  return tsPromise;
}

async function transpile(
  code: string,
  path: string,
  warnings: string[]
): Promise<string> {
  const isTsx = /\.tsx$/i.test(path);
  const isJsx = /\.jsx$/i.test(path);
  try {
    const ts = await loadTs();
    const out = ts.transpileModule(code, {
      fileName: path,
      compilerOptions: {
        target: ts.ScriptTarget.ES2019,
        module: ts.ModuleKind.ESNext,
        jsx: isTsx || isJsx ? ts.JsxEmit.ReactJSX : undefined,
        esModuleInterop: true,
      },
    });
    return out.outputText;
  } catch (e) {
    warnings.push(`Could not transpile ${path}: ${e instanceof Error ? e.message : e}`);
    return code;
  }
}

/* ---------------- file tree ---------------- */

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

export function buildFileTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", isDir: true, children: [] };
  for (const p of paths) {
    const parts = p.split("/");
    let node = root;
    parts.forEach((part, i) => {
      const isDir = i < parts.length - 1;
      const path = parts.slice(0, i + 1).join("/");
      let child = node.children.find((c) => c.name === part && c.isDir === isDir);
      if (!child) {
        child = { name: part, path, isDir, children: [] };
        node.children.push(child);
      }
      node = child;
    });
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) =>
      a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1
    );
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

/* ---------------- preview bundling ---------------- */

const ASSET_EXT = /\.(png|jpe?g|gif|webp|svg|ico)$/i;
const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
};

const CONSOLE_HOOK = `<script>(function(){function fmt(v){try{if(v instanceof Error)return v.message;if(typeof v==="object")return JSON.stringify(v);return String(v)}catch(e){return String(v)}}function send(level,args){try{parent.postMessage({__sbx:true,level:level,text:args.map(fmt).join(" ")},"*")}catch(e){}}["log","warn","error","info"].forEach(function(k){var o=console[k];console[k]=function(){send(k,Array.prototype.slice.call(arguments));if(o)o.apply(console,arguments)}});window.addEventListener("error",function(e){send("error",[e.message+(e.lineno?" @ line "+e.lineno:"")])});window.addEventListener("unhandledrejection",function(e){send("error",["Unhandled promise rejection: "+fmt(e.reason)])})})();<\/script>`;

const REACT_IMPORTMAP = `<script type="importmap">{"imports":{"react":"https://esm.sh/react@18.3.1","react-dom":"https://esm.sh/react-dom@18.3.1","react-dom/client":"https://esm.sh/react-dom@18.3.1/client","react/jsx-runtime":"https://esm.sh/react@18.3.1/jsx-runtime","react/jsx-dev-runtime":"https://esm.sh/react@18.3.1/jsx-dev-runtime"}}</script>`;

/** Bundle the virtual file system into a single runnable HTML document. */
export async function buildPreview(files: Record<string, VFile>): Promise<{
  html: string;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const entries = Object.values(files);

  // public/ assets + root assets -> blob URLs, with alias lookups
  const assetUrls = new Map<string, string>();
  const assetFor = (path: string): string | null => {
    if (!files[path] || !ASSET_EXT.test(path)) return null;
    const cached = assetUrls.get(path);
    if (cached) return cached;
    const ext = (path.split(".").pop() || "").toLowerCase();
    const url = URL.createObjectURL(
      new Blob([files[path].content], { type: MIME[ext] || "application/octet-stream" })
    );
    assetUrls.set(path, url);
    return url;
  };
  const resolveAsset = (fromPath: string, spec: string): string | null => {
    const cleaned = spec.replace(/^\//, "").replace(/^public\//, "");
    const candidates = [
      resolvePath(fromPath, spec),
      spec.replace(/^\//, ""),
      `public/${cleaned}`,
      cleaned,
    ];
    for (const c of candidates) {
      const url = assetFor(c);
      if (url) return url;
    }
    return null;
  };

  // transpile pass for TS/TSX/JSX modules
  const transpiled = new Map<string, string>();
  let usesReact = false;
  for (const f of entries) {
    if (/\.(ts|tsx|jsx)$/i.test(f.path)) {
      transpiled.set(f.path, await transpile(f.content, f.path, warnings));
      if (/\.(tsx|jsx)$/i.test(f.path)) usesReact = true;
    } else {
      transpiled.set(f.path, f.content);
    }
    if (/\bfrom\s+["']react(-dom)?(\/\w+)?["']|\bimport\s+React\b/.test(f.content)) {
      usesReact = true;
    }
  }

  // data: URL module graph for ES-module scripts
  const dataUrls = new Map<string, string>();
  const sourceOf = (path: string): string => transpiled.get(path) ?? files[path]?.content ?? "";
  const dataFor = (path: string): string => {
    const cached = dataUrls.get(path);
    if (cached) return cached;
    if (!files[path]) return "";
    dataUrls.set(path, "about:blank#pending");
    const code = sourceOf(path).replace(
      /(from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g,
      (_full, pre: string, spec: string) => {
        const dep = resolvePath(path, spec);
        const tries = [dep, `${dep}.ts`, `${dep}.tsx`, `${dep}.js`, `${dep}.jsx`, `${dep}/index.ts`, `${dep}/index.js`];
        for (const t of tries) {
          if (files[t]) return `${pre}'${dataFor(t)}'`;
        }
        warnings.push(`Unresolved import "${spec}" in ${path}`);
        return `${pre}'${spec}'`;
      }
    );
    const url = "data:text/javascript;charset=utf-8," + encodeURIComponent(code);
    dataUrls.set(path, url);
    return url;
  };

  const entry =
    files["index.html"] || entries.find((f) => /\.html?$/i.test(f.path)) || null;
  const entryPath = entry ? entry.path : "index.html";

  let html: string;
  if (entry) {
    html = sourceOf(entryPath);
    html = html.replace(
      /<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi,
      (full, href: string) => {
        const p = resolvePath(entryPath, href);
        const f = files[p];
        return f ? `<style>\n${sourceOf(p)}\n</style>` : full;
      }
    );
    html = html.replace(
      /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
      (full, pre: string, src: string, post: string) => {
        const p = resolvePath(entryPath, src);
        const f = files[p];
        if (!f) return full;
        const isModule =
          /type\s*=\s*["']module["']/i.test(pre + post) || /\.(mjs|ts|tsx|jsx)$/i.test(src);
        if (isModule) {
          const url = dataFor(p);
          return url ? `<script type="module" src="${url}"></script>` : full;
        }
        return `<script>\n${sourceOf(p)}\n<\/script>`;
      }
    );
  } else {
    if (!entries.length) return { html: "", warnings };
    warnings.push("No index.html found — generated a shell page.");
    const css = entries.filter((f) => /\.css$/i.test(f.path));
    const js = entries.filter((f) => /\.(m?js|ts|tsx|jsx)$/i.test(f.path));
    const styleTags = css.map((f) => `<style>\n${sourceOf(f.path)}\n</style>`).join("\n");
    const scriptTags = js
      .map((f) =>
        /\bimport\s|\bexport\s|\.(ts|tsx|jsx)$/i.test(f.path + f.content.slice(0, 0)) ||
        /\.(ts|tsx|jsx)$/i.test(f.path) ||
        /\bimport\s|\bexport\s/.test(f.content)
          ? `<script type="module" src="${dataFor(f.path)}"></script>`
          : `<script>\n${sourceOf(f.path)}\n<\/script>`
      )
      .join("\n");
    html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styleTags}</head><body>${scriptTags}</body></html>`;
  }

  // swap asset references for blob URLs
  html = html.replace(/(src|href)=["']([^"']+)["']/gi, (full, attr: string, spec: string) => {
    if (/^(data:|blob:|https?:|mailto:|#)/i.test(spec)) return full;
    const url = resolveAsset(entryPath, spec);
    return url ? `${attr}="${url}"` : full;
  });
  html = html.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi, (full, spec: string) => {
    if (/^(data:|blob:|https?:|#)/i.test(spec)) return full;
    const url = resolveAsset(entryPath, spec);
    return url ? `url(${url})` : full;
  });

  if (usesReact && !/<script\b[^>]*importmap/i.test(html)) {
    html = REACT_IMPORTMAP + html;
    warnings.push("React 18 injected from CDN (esm.sh) for .tsx/.jsx modules.");
  }

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>${CONSOLE_HOOK}`);
  } else {
    html = CONSOLE_HOOK + html;
  }
  return { html, warnings };
}
