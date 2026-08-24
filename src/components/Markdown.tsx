import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { PrismLight as Highlighter } from "react-syntax-highlighter";
import jsLang from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import tsLang from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import jsxLang from "react-syntax-highlighter/dist/esm/languages/prism/jsx";
import tsxLang from "react-syntax-highlighter/dist/esm/languages/prism/tsx";
import pyLang from "react-syntax-highlighter/dist/esm/languages/prism/python";
import jsonLang from "react-syntax-highlighter/dist/esm/languages/prism/json";
import bashLang from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import cssLang from "react-syntax-highlighter/dist/esm/languages/prism/css";
import markupLang from "react-syntax-highlighter/dist/esm/languages/prism/markup";
import mdLang from "react-syntax-highlighter/dist/esm/languages/prism/markdown";
import { Check, Copy } from "lucide-react";

Highlighter.registerLanguage("javascript", jsLang);
Highlighter.registerLanguage("js", jsLang);
Highlighter.registerLanguage("typescript", tsLang);
Highlighter.registerLanguage("ts", tsLang);
Highlighter.registerLanguage("jsx", jsxLang);
Highlighter.registerLanguage("tsx", tsxLang);
Highlighter.registerLanguage("python", pyLang);
Highlighter.registerLanguage("py", pyLang);
Highlighter.registerLanguage("json", jsonLang);
Highlighter.registerLanguage("bash", bashLang);
Highlighter.registerLanguage("sh", bashLang);
Highlighter.registerLanguage("shell", bashLang);
Highlighter.registerLanguage("css", cssLang);
Highlighter.registerLanguage("html", markupLang);
Highlighter.registerLanguage("xml", markupLang);
Highlighter.registerLanguage("svg", markupLang);
Highlighter.registerLanguage("markdown", mdLang);
Highlighter.registerLanguage("md", mdLang);

const theme: Record<string, React.CSSProperties> = {
  'code[class*="language-"]': {
    color: "#d4d4d4",
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
    fontSize: "13px",
    lineHeight: 1.65,
    background: "none",
    whiteSpace: "pre",
  },
  'pre[class*="language-"]': { background: "none", margin: 0, padding: "14px 16px" },
  comment: { color: "#6a9955", fontStyle: "italic" },
  "block-comment": { color: "#6a9955" },
  string: { color: "#ce9178" },
  "template-string": { color: "#ce9178" },
  number: { color: "#b5cea8" },
  boolean: { color: "#569cd6" },
  keyword: { color: "#569cd6" },
  function: { color: "#dcdcaa" },
  "function-name": { color: "#dcdcaa" },
  "class-name": { color: "#4ec9b0" },
  tag: { color: "#569cd6" },
  "attr-name": { color: "#9cdcfe" },
  "attr-value": { color: "#ce9178" },
  punctuation: { color: "#808080" },
  operator: { color: "#d4d4d4" },
  property: { color: "#9cdcfe" },
  regex: { color: "#d16969" },
  constant: { color: "#569cd6" },
  builtin: { color: "#4ec9b0" },
  doctype: { color: "#6a9955" },
  selector: { color: "#d7ba7d" },
  atrule: { color: "#c586c0" },
  url: { color: "#ce9178" },
};

function CodeBlock({ lang, value }: { lang: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div className="anim-fade my-3 overflow-hidden rounded-lg border border-ink-600/60 bg-[#1a1a1a]">
      <div className="flex items-center justify-between bg-ink-700 px-4 py-1.5">
        <span className="text-xs font-medium text-ink-300">{lang || "code"}</span>
        <button
          onClick={copy}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-ink-300 transition-colors hover:bg-white/10 hover:text-ink-100"
        >
          {copied ? (
            <>
              <Check size={13} className="text-ok" /> Copied!
            </>
          ) : (
            <>
              <Copy size={13} /> Copy code
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto">
        <Highlighter language={lang || "text"} style={theme} PreTag="pre">
          {value}
        </Highlighter>
      </div>
    </div>
  );
}

const components: Record<string, React.ComponentType<any>> = {
  pre: ({ children }) => <>{children}</>,
  code({ className, children }: { className?: string; children?: React.ReactNode }) {
    const match = /language-([\w+-]+)/.exec(className || "");
    const text = String(children ?? "").replace(/\n$/, "");
    if (!match && !text.includes("\n")) {
      return (
        <code className="rounded-md bg-ink-700 px-1.5 py-0.5 font-mono text-[13px] text-ink-200">
          {children}
        </code>
      );
    }
    return <CodeBlock lang={match ? match[1] : ""} value={text} />;
  },
  p: ({ children }) => <p className="my-3 first:mt-0 last:mb-0">{children}</p>,
  h1: ({ children }) => (
    <h1 className="mb-3 mt-5 text-2xl font-semibold first:mt-0">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-2.5 mt-5 text-xl font-semibold first:mt-0">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-2 mt-4 text-lg font-semibold first:mt-0">{children}</h3>
  ),
  ul: ({ children }) => <ul className="my-3 list-disc space-y-1 pl-6">{children}</ul>,
  ol: ({ children }) => (
    <ol className="my-3 list-decimal space-y-1 pl-6">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-0.5 leading-7">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-ink-500 pl-4 text-ink-300">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-link underline decoration-link/40 underline-offset-2 hover:decoration-link"
    >
      {children}
    </a>
  ),
  hr: () => <hr className="my-5 border-ink-600" />,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-ink-600">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-ink-700">{children}</thead>,
  th: ({ children }) => (
    <th className="border-b border-ink-600 px-3 py-2 text-left font-semibold">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-ink-600/60 px-3 py-2 align-top">{children}</td>
  ),
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
};

const Markdown = memo(function Markdown({ content }: { content: string }) {
  return (
    <div className="text-[15px] leading-7 text-ink-100">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
});

export default Markdown;
