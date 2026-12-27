/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

declare module "*?url" {
  const src: string;
  export default src;
}

declare module "*right-release.config.mjs" {
  interface ReleaseArtifact {
    key: string;
    file: string;
  }
  interface ReleaseTarget {
    installer: { artifacts: readonly [ReleaseArtifact, ...ReleaseArtifact[]] };
  }
  const config: {
    version: string;
    targets: { mac: ReleaseTarget; win: ReleaseTarget };
  };
  export default config;
}
