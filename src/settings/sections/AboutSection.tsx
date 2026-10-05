import { UpdatesSection } from "./UpdatesSection";

const footerLink = "text-copper-hi underline-offset-4 hover:underline";

export function AboutSection() {
  return (
    <div data-about-section className="flex h-full min-h-0 flex-col pr-9 text-sm text-muted">
      <div className="rounded-lg border border-line bg-panel/55 px-4 py-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="[font-family:var(--font-wordmark)] text-3xl leading-none tracking-[0.01em] text-paper">
            View<span className="text-copper">Right</span>
          </div>
          <div className="flex items-center gap-1.5 font-sans text-[10px] text-muted-2">
            <span className="rounded-full border border-line bg-ink/25 px-2 py-1">Local-first</span>
          </div>
        </div>
        <p className="mt-1 text-xs text-paper/75">
          Your documents, opened locally and kept on your device.
        </p>
        <div
          data-about-contact
          className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/70 pt-2 font-sans text-[10px]"
        >
          <a className={footerLink} href="https://viewright.cc">
            viewright.cc
          </a>
          <a className={footerLink} href="mailto:hello@viewright.cc">
            hello@viewright.cc
          </a>
        </div>
      </div>

      <UpdatesSection />

      {/* Permanent legal links remain available after installer acceptance. */}
      <div className="mt-3 border-t border-line pt-2 font-sans text-[10px] text-muted-2">
        <p className="mb-1.5">Right Suite Desktop License v1.0</p>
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
