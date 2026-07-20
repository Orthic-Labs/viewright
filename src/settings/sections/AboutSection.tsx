import type { ReactNode } from "react";
import { APP_VERSION } from "../../state/updateLicense";

const footerLink = "text-copper-hi underline-offset-4 hover:underline";

export function AboutSection() {
  return (
    <div className="flex min-h-[500px] flex-col text-sm text-muted">
      <div className="rounded-lg border border-line bg-panel/55 px-6 py-8 text-center">
        <div className="[font-family:var(--font-wordmark)] text-5xl leading-none tracking-[0.01em] text-paper">
          View<span className="text-copper">Right</span>
        </div>
        <p className="mx-auto mt-3 max-w-md font-serif text-base text-paper/90">
          Your documents, opened locally and kept on your device.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] text-muted-2">
          <span className="rounded-full border border-line bg-ink/25 px-3 py-1">
            Version {APP_VERSION}
          </span>
          <span className="rounded-full border border-line bg-ink/25 px-3 py-1">
            Free app · all features
          </span>
          <span className="rounded-full border border-line bg-ink/25 px-3 py-1">Local-first</span>
        </div>
      </div>

      <div className="mt-5 divide-y divide-line rounded-lg border border-line">
        <InfoRow label="Website">
          <a className={footerLink} href="https://viewright.cc">
            viewright.cc
          </a>
        </InfoRow>
        <InfoRow label="Support">
          <a className={footerLink} href="mailto:hello@viewright.cc">
            hello@viewright.cc
          </a>
        </InfoRow>
        <InfoRow label="Desktop license">Right Suite Desktop License v1.0</InfoRow>
      </div>

      {/* Permanent legal links remain available after installer acceptance. */}
      <div className="mt-auto border-t border-line pt-4 font-mono text-[11px] text-muted-2">
        <nav aria-label="Legal documents" className="flex flex-wrap gap-x-3 gap-y-1">
          <a className={footerLink} href="https://viewright.cc/legal/license/">
            Ownership Notice
          </a>
          <a className={footerLink} href="https://viewright.cc/legal/eula/">
            EULA
          </a>
          <a className={footerLink} href="https://viewright.cc/legal/acceptable-use/">
            Acceptable Use
          </a>
          <a className={footerLink} href="https://viewright.cc/legal/product-schedule/">
            Product Schedule
          </a>
          <a className={footerLink} href="https://viewright.cc/privacy/">
            Privacy
          </a>
          <a className={footerLink} href="https://viewright.cc/legal/third-party/">
            Third-party Notices
          </a>
        </nav>
      </div>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="text-xs text-muted-2">{label}</span>
      <span className="text-right font-mono text-xs text-paper">{children}</span>
    </div>
  );
}
