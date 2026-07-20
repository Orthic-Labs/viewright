import type { ReactNode } from "react";
import { APP_VERSION } from "../../state/updateLicense";
import { UpdatesSection } from "./UpdatesSection";

const footerLink = "text-copper-hi underline-offset-4 hover:underline";

export function AboutSection() {
  return (
    <div className="space-y-4 pr-9 text-sm text-muted">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-panel/55 px-4 py-4">
        <div className="min-w-0">
          <div className="[font-family:var(--font-wordmark)] text-4xl leading-none tracking-[0.01em] text-paper">
            View<span className="text-copper">Right</span>
          </div>
          <p className="mt-1.5 text-xs text-paper/80">
            Your documents, opened locally and kept on your device.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-[10px] text-muted-2">
          <span className="rounded-full border border-line bg-ink/25 px-2.5 py-1">
            Version {APP_VERSION}
          </span>
          <span className="rounded-full border border-line bg-ink/25 px-2.5 py-1">Local-first</span>
        </div>
      </div>

      <UpdatesSection />

      <div className="grid divide-y divide-line rounded-lg border border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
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
      <div className="border-t border-line pt-3 font-mono text-[10px] text-muted-2">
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
    <div className="flex min-w-0 flex-col gap-1 px-3 py-2.5">
      <span className="text-[10px] uppercase tracking-[0.12em] text-muted-2">{label}</span>
      <span className="truncate font-mono text-[11px] text-paper">{children}</span>
    </div>
  );
}
