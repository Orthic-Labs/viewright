import { APP_VERSION } from "../../state/updateLicense";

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
        <p>License: Proprietary Evaluation License</p>
        <p>
          Support:{" "}
          <a
            className="text-copper-hi underline-offset-4 hover:underline"
            href="mailto:hello@viewright.cc"
          >
            hello@viewright.cc
          </a>
        </p>
        <p>
          Website:{" "}
          <a
            className="text-copper-hi underline-offset-4 hover:underline"
            href="https://viewright.cc"
          >
            viewright.cc
          </a>
        </p>
      </div>
    </div>
  );
}
