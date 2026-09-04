"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAssistant } from "./assistant-context";
import { ASSISTANT_NAME } from "@/lib/assistant/constants";

interface Destination {
  icon: string;
  label: string;
  hint: string;
  href: string;
}

const DESTINATIONS: Destination[] = [
  { icon: "🏠", label: "Go to Home", hint: "Page", href: "/" },
  { icon: "👥", label: "Go to People", hint: "Page", href: "/people" },
  { icon: "🔑", label: "Go to Who sees what", hint: "Page", href: "/access" },
  { icon: "⚡", label: "Go to Automations", hint: "Page", href: "/automations" },
  { icon: "🕘", label: "Go to History", hint: "Page", href: "/activity" },
  { icon: "⚙️", label: "Go to Settings", hint: "Page", href: "/settings" },
];

/**
 * Global Cmd/Ctrl+K palette - destinations plus a free-text "Ask Axon: ..."
 * entry that routes through the same sendChatMessage() every other trigger
 * uses, so the result surfaces via whichever of (Home thread / floating
 * dock) is appropriate for wherever the palette happened to be opened from.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { sendChatMessage } = useAssistant();
  const inputRef = useRef<HTMLInputElement>(null);
  // A backdrop onClick alone closes the palette even for a text-selection
  // drag that starts inside the input and ends outside it - a click's
  // target is wherever the mouse button is released, not where it went
  // down, so that drag never touches the inner content div's
  // stopPropagation at all. Only close when BOTH the mousedown and the
  // click landed on the backdrop itself, not the content.
  const mouseDownOnBackdrop = useRef(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        setQuery("");
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    // The top bar's own search/⌘K button dispatches this instead of sharing
    // state via a dedicated context - a single global boolean doesn't
    // warrant one more provider in the tree.
    function onOpenRequest() {
      setOpen(true);
      setQuery("");
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("handoff:open-command-palette", onOpenRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("handoff:open-command-palette", onOpenRequest);
    };
  }, []);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim();
  const matches = DESTINATIONS.filter((d) => !q || d.label.toLowerCase().includes(q.toLowerCase()));

  function goTo(href: string) {
    setOpen(false);
    router.push(href);
  }

  function askAxon() {
    if (!q) return;
    setOpen(false);
    void sendChatMessage(q);
  }

  function openAxonTrail() {
    setOpen(false);
    window.dispatchEvent(new CustomEvent("handoff:open-axon-trail"));
  }

  function openAgenticScan() {
    setOpen(false);
    window.dispatchEvent(new CustomEvent("handoff:open-agentic-scan"));
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Enter") return;
    if (matches.length > 0) goTo(matches[0].href);
    else askAxon();
  }

  return (
    <div
      onMouseDown={(e) => {
        mouseDownOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (mouseDownOnBackdrop.current && e.target === e.currentTarget) setOpen(false);
      }}
      className="fixed inset-0 z-50 flex justify-center bg-[rgba(4,6,12,0.55)] pt-[14vh] animate-[overlayIn_0.15s_ease]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="h-fit w-[540px] animate-[popIn_0.2s_cubic-bezier(.2,.7,.3,1)] overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_24px_70px_rgba(0,0,0,.5)]"
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={`Type a page, or anything for ${ASSISTANT_NAME}…`}
          className="w-full border-0 border-b border-border-subtle bg-transparent px-[18px] py-4 text-[14.5px] text-ink outline-none placeholder:text-faint"
        />
        <div className="max-h-80 overflow-y-auto p-2">
          {q && (
            <button
              onClick={askAxon}
              className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] text-body transition-colors hover:bg-brand-tint"
            >
              <span className="text-sm">✨</span>
              <span className="flex-1 font-medium text-ink">Ask {ASSISTANT_NAME}: &ldquo;{q}&rdquo;</span>
              <span className="text-[11.5px] text-faintest">Enter</span>
            </button>
          )}
          {matches.map((d) => (
            <button
              key={d.href}
              onClick={() => goTo(d.href)}
              className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] text-body transition-colors hover:bg-brand-tint"
            >
              <span className="text-sm">{d.icon}</span>
              <span className="flex-1 font-medium text-ink">{d.label}</span>
              <span className="text-[11.5px] text-faintest">{d.hint}</span>
            </button>
          ))}
          {/* A deliberately small second section - the two global actions
              added across the presence-layer work (the Trail panel, then
              the agentic scan). The design bundle's own "Because you're
              looking at X" per-page contextual section needs page-aware
              state this app doesn't expose in a reusable way yet - still
              out of scope here. */}
          {!q && (
            <>
              <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-faintest">Across the workspace</div>
              <button
                onClick={openAxonTrail}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] text-body transition-colors hover:bg-brand-tint"
              >
                <span className="text-sm">🕘</span>
                <span className="flex-1 font-medium text-ink">Open {ASSISTANT_NAME} trail</span>
                <span className="text-[11.5px] text-faintest">Past threads</span>
              </button>
              <button
                onClick={openAgenticScan}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] text-body transition-colors hover:bg-brand-tint"
              >
                <span className="text-sm">⌁</span>
                <span className="flex-1 font-medium text-ink">Scan third-party apps</span>
                <span className="text-[11.5px] text-faintest">{ASSISTANT_NAME} takes over</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
