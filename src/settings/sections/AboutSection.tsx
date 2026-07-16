import { APP_VERSION } from "../../state/updateLicense";

const footerLink = "text-copper-hi underline-offset-4 hover:underline";

export function AboutSection() {
  return (
    <div className="space-y-3 text-sm text-muted">
      <p className="font-serif text-2xl text-paper">
        View<span className="text-copper">Right</span>
      </p>
      <p>
        A local-first document and image workstation for reading, editing, and inspecting files on
        your own machine.
      </p>
      <div className="space-y-1 font-mono text-xs text-muted-2">
        <p>Version {APP_VERSION} · Tauri 2 · fully offline</p>
        <p className="select-text">
          Build {typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev"}
        </p>
        <p>License: Right Suite Desktop License v1.0</p>
        <p>
          Support:{" "}
          <a className={footerLink} href="mailto:hello@viewright.cc">
            hello@viewright.cc
          </a>
        </p>
        <p>
          Website:{" "}
          <a className={footerLink} href="https://viewright.cc">
            viewright.cc
          </a>
        </p>
      </div>
      {/* Permanent legal links remain available after installer acceptance. */}
      <div className="space-y-1 border-t border-line pt-3 font-mono text-xs text-muted-2">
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
