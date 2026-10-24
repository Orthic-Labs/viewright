// Resolve conditions for the browser-QA build (`VITE_VIEWRIGHT_BROWSER_QA=1`) only. `@rightkit/license/testing`
// (the in-memory licence mock behind src/state/browserQaLicense.ts) exports under the `development` condition alone,
// so QA builds list it. vite.config.ts applies this list only when the QA flag is set; a release build never does, and
// @rightkit/release's production-mode gate (production-mode.mjs) refuses a release vite config that names the condition.
export const BROWSER_QA_RESOLVE_CONDITIONS = ["development", "module", "browser", "import"];
