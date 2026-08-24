import { useMemo, useState } from "react";
import {
  Download,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import Logo from "./Logo";
import { groupChats } from "../lib/store";
import type { Chat } from "../lib/store";

interface Props {
  open: boolean;
  deskOpen: boolean;
  onClose: () => void;
  chats: Chat[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onExport: (id: string) => void;
  onSettings: () => void;
  hasKey: boolean;
}

export default function Sidebar({
  open,
  deskOpen,
  onClose,
  chats,
  activeId,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onExport,
  onSettings,
  hasKey,
}: Props) {
  const [filter, setFilter] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const groups = useMemo(
    () =>
      groupChats(
        filter.trim()
          ? chats.filter((c) =>
              c.title.toLowerCase().includes(filter.trim().toLowerCase())
            )
          : chats
      ),
    [chats, filter]
  );

  const commitRename = () => {
    if (editing && draft.trim()) onRename(editing, draft.trim());
    setEditing(null);
  };

  const collapsed = !deskOpen;

  return (
    <>
      {/* mobile backdrop */}
      <div
        className={`fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 ease-smooth md:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-full w-[262px] shrink-0 transform flex-col overflow-hidden bg-ink-900 transition-all duration-300 ease-smooth md:static md:z-auto ${
          open ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        } ${collapsed ? "md:w-0 md:translate-x-0 md:opacity-0" : "md:w-[262px] md:translate-x-0 md:opacity-100"}`}
      >
        <div
          className={`flex h-full w-[262px] shrink-0 flex-col transition-opacity duration-200 ${
            collapsed ? "md:pointer-events-none md:opacity-0" : "md:opacity-100"
          }`}
        >
          {/* top row */}
          <div className="flex items-center justify-between px-3 pt-3 pb-1">
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-ink-100">
              <Logo size={20} className="text-ink-100" />
              <span className="text-[15px] font-semibold tracking-tight">ChatGPT</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={onNew}
                title="New chat"
                className="rounded-lg p-2 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100"
              >
                <Pencil size={16} />
              </button>
              <button
                onClick={onClose}
                title="Close sidebar"
                className="rounded-lg p-2 text-ink-300 transition-colors hover:bg-white/5 hover:text-ink-100 md:hidden"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* search */}
          <div className="px-3 pb-2">
            <div className="flex items-center gap-2 rounded-lg bg-ink-800 px-3 py-1.5 ring-1 ring-white/5 transition-shadow focus-within:ring-white/15">
              <Search size={14} className="shrink-0 text-ink-400" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search chats"
                className="w-full bg-transparent text-sm text-ink-100 placeholder:text-ink-400"
              />
            </div>
          </div>

          {/* history */}
          <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {groups.length === 0 && (
              <p className="px-3 py-6 text-center text-[13px] text-ink-400">
                {filter ? "No chats match your search." : "No conversations yet."}
              </p>
            )}
            {groups.map((g) => (
              <div key={g.label}>
                <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                  {g.label}
                </p>
                {g.items.map((c) => (
                  <div key={c.id} className="group relative">
                    {editing === c.id ? (
                      <input
                        autoFocus
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setEditing(null);
                        }}
                        className="mx-1 my-0.5 w-[calc(100%-8px)] rounded-lg bg-ink-700 px-3 py-2 text-sm text-ink-100 ring-1 ring-link/50"
                      />
                    ) : (
                      <button
                        onClick={() => {
                          onSelect(c.id);
                          onClose();
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                          activeId === c.id
                            ? "bg-ink-700 text-ink-100"
                            : "text-ink-200 hover:bg-ink-800"
                        }`}
                      >
                        <span className="truncate">{c.title || "New chat"}</span>
                        {c.mode === "build" && (
                          <span className="shrink-0 rounded bg-ink-600 px-1.5 py-px text-[10px] font-semibold text-ink-300">
                            BUILD
                          </span>
                        )}
                      </button>
                    )}
                    {editing !== c.id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuFor(menuFor === c.id ? null : c.id);
                        }}
                        className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-300 transition-all hover:bg-ink-600 hover:text-ink-100 ${
                          menuFor === c.id
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    )}
                    {menuFor === c.id && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setMenuFor(null)}
                        />
                        <div className="anim-scalein absolute right-1 top-9 z-50 w-44 origin-top-right rounded-xl border border-white/10 bg-ink-700 p-1 shadow-2xl">
                          <button
                            onClick={() => {
                              setEditing(c.id);
                              setDraft(c.title);
                              setMenuFor(null);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-100 hover:bg-white/10"
                          >
                            <Pencil size={14} /> Rename
                          </button>
                          <button
                            onClick={() => {
                              onExport(c.id);
                              setMenuFor(null);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-100 hover:bg-white/10"
                          >
                            <Download size={14} /> Export Markdown
                          </button>
                          <button
                            onClick={() => {
                              onDelete(c.id);
                              setMenuFor(null);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10"
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </nav>

          {/* bottom */}
          <div className="border-t border-white/5 p-2">
            {!hasKey && (
              <button
                onClick={onSettings}
                className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-warn transition-colors hover:bg-white/5"
              >
                <KeyRound size={15} /> Add your Groq API key
              </button>
            )}
            <button
              onClick={onSettings}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-200 transition-colors hover:bg-ink-800"
            >
              <Settings size={15} /> Settings
            </button>
            <div className="flex items-center gap-2 px-3 pb-1 pt-2 text-[11px] text-ink-400">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-ok" />
              Powered by Groq · models sync live
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
