import { useEffect, useState } from "react";
import {
  inTauri,
  markdownAssociationStatus,
  setMarkdownDefaultHandler,
} from "../../state/tauriBridge";
import type { MarkdownAssociationStatus, MarkdownUtiHandlerStatus } from "../../state/tauriBridge";
import { isMac } from "../../platform";

/** One UTI row: identifier → current preferred handler (verified from
 *  LaunchServices, never assumed). */
export function describeHandler(handler: MarkdownUtiHandlerStatus): string {
  const target = handler.viewrightIsPreferred
    ? "ViewRight"
    : (handler.preferredHandler ?? "no handler");
  return `${handler.uti} → ${target}`;
}

/** True when every Markdown target UTI resolves to ViewRight (contract 15 §8:
 *  the action's result is verified, partial failure is surfaced, and MDX does
 *  not gate Markdown success). */
export function allHandlersPreferred(status: MarkdownAssociationStatus | null): boolean {
  if (!status || status.handlers.length === 0) return false;
  // Markdown success is canonical + Typora + dynamically resolved `.md` UTI.
  // MDX (`app.viewright.mdx`) is a separate ViewRight-owned type and never
  // gates Markdown success.
  const markdownUtis = new Set([
    "net.daringfireball.markdown",
    "io.typora.markdown",
    ...(status.mdResolvedUti ? [status.mdResolvedUti] : []),
  ]);
  const relevant = status.handlers.filter((h) => markdownUtis.has(h.uti));
  return relevant.length > 0 && relevant.every((h) => h.viewrightIsPreferred);
}

export function MacFileAssociationsBlock() {
  const [status, setStatus] = useState<MarkdownAssociationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isMac() || !inTauri()) return;
    let cancelled = false;
    markdownAssociationStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        /* surfaced by the action itself; the panel just stays quiet */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isMac() || !inTauri()) return null;

  const apply = async () => {
    setBusy(true);
    setError("");
    try {
      await setMarkdownDefaultHandler();
      // Re-query the source of truth rather than trusting the write.
      const verified = await markdownAssociationStatus();
      setStatus(verified);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const complete = allHandlersPreferred(status);

  return (
    <section className="space-y-2 border-b border-line pb-4">
      <h3 className="font-sans text-sm font-semibold text-paper">
        macOS Markdown file associations
      </h3>
      <p className="text-xs text-muted-2">
        Applies ViewRight as the default Markdown opener for every Markdown type macOS may resolve —
        the canonical Markdown type, Typora&rsquo;s Markdown type, and the dynamically resolved
        <code className="mx-1">.md</code> UTI — then verifies what LaunchServices/NSWorkspace now
        reports. MDX (<code>app.viewright.mdx</code>) is a separate ViewRight-owned association
        and never gates Markdown success. Per-file overrides are never touched, and ViewRight never
        reasserts itself on its own.
      </p>
      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
        <button
          type="button"
          onClick={() => void apply()}
          disabled={busy}
          className="vr-press vr-focus rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30 disabled:opacity-50"
          data-testid="mac-make-default-markdown"
        >
          {busy ? "Applying..." : "Make ViewRight Default for Markdown"}
        </button>
        {status && (
          <span className={complete ? "text-copper-hi" : "text-red-300"}>
            {complete
              ? "ViewRight is the default for all target types"
              : "Not all target types resolve to ViewRight"}
          </span>
        )}
        {status?.mdResolvedUti && (
          <span className="text-muted-2">.md currently resolves as {status.mdResolvedUti}</span>
        )}
      </div>
      {status && (
        <ul
          className="space-y-0.5 rounded border border-line bg-ink/40 p-2 font-mono text-[11px] text-muted-2"
          data-testid="mac-association-handlers"
        >
          {status.handlers.map((h) => (
            <li key={h.uti} className={h.viewrightIsPreferred ? "text-copper-hi" : undefined}>
              {describeHandler(h)}
            </li>
          ))}
        </ul>
      )}
      {status && (
        <div
          className="rounded border border-line bg-ink/40 p-2 font-mono text-[11px] text-muted-2"
          data-testid="mac-association-diagnostics"
        >
          <div>ViewRight supports: {(status.viewRightSupports ?? []).join(", ") || "—"}</div>
          <div>
            Typora support:{" "}
            {status.typoraSupport ? status.typoraSupport.join(", ") : "not installed / no LSItemContentTypes"}
          </div>
          <div>
            Typora exports:{" "}
            {status.typoraExports ? status.typoraExports.join(", ") : "not installed / no UTExportedTypeDeclarations"}
          </div>
        </div>
      )}
      {error && <p className="font-mono text-xs text-red-300">{error}</p>}
    </section>
  );
}
