"use client";

import { memo } from "react";
import ReactMarkdown from "react-markdown";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Axon's own narration regularly uses basic markdown (bold, numbered/bulleted
 * troubleshooting steps) - assistant-message.tsx's chat bubble used to render
 * message.text as a raw string, so that markdown showed up as literal **
 * and list markers instead of actual formatting. Deliberately only used for
 * Axon's own generated text, not user-authored strings (chat input, auto-reply
 * messages, etc.) - there's no reason to markdown-render someone's own typed
 * text back at them.
 */
const LINK_CLASS = "text-brand underline underline-offset-2 hover:text-brand-hover";

// Subscribes to the route itself, rather than MarkdownMessage doing it and
// passing pathname down - every rendered message used to re-render (and
// react-markdown used to fully re-parse its text) on every single
// navigation just so this one comparison could re-run. Isolating the
// subscription here means React only re-renders this leaf in place when the
// route changes; MarkdownMessage and the rest of the message tree don't
// re-render at all.
function InternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  // A link to the page the user is already on is dead weight - suppressed
  // here at render time rather than left to the model reliably remembering
  // not to write one (this route runs at thinking:disabled/effort:low,
  // exactly where "please don't do X" instructions are least trustworthy).
  if (href === pathname) {
    return <>{children}</>;
  }
  // Internal links get real client-side routing (same tab, no full reload).
  return (
    <Link href={href} className={LINK_CLASS}>
      {children}
    </Link>
  );
}

// Memoized on `text` alone - a growing conversation re-renders this
// component's parent on every new message; without this, react-markdown
// would re-parse every earlier message's full text on every single new
// message too, not just the one that actually changed.
export const MarkdownMessage = memo(function MarkdownMessage({ text }: { text: string }) {
  return (
    <ReactMarkdown
      components={{
        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
        strong: ({ children }) => <strong className="font-semibold text-panel-title">{children}</strong>,
        em: ({ children }) => <em className="italic">{children}</em>,
        ul: ({ children }) => <ul className="mb-2 ml-4 list-disc space-y-1 last:mb-0">{children}</ul>,
        ol: ({ children }) => <ol className="mb-2 ml-4 list-decimal space-y-1 last:mb-0">{children}</ol>,
        li: ({ children }) => <li className="pl-0.5">{children}</li>,
        a: ({ children, href }) => {
          const isInternal = href?.startsWith("/");
          if (isInternal && href) {
            return <InternalLink href={href}>{children}</InternalLink>;
          }
          // External links keep opening in a new tab.
          return (
            <a href={href} target="_blank" rel="noreferrer" className={LINK_CLASS}>
              {children}
            </a>
          );
        },
        code: ({ children }) => (
          <code className="rounded bg-black/20 px-1 py-0.5 font-mono text-[12.5px]">{children}</code>
        ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
});
