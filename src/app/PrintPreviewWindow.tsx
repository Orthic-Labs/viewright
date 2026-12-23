import React from "react";
import { createRoot } from "react-dom/client";
import { usePrintPreviewWindowModel } from "@rightkit/document-workspace";

function PrintPreviewWindow() {
  const { error } = usePrintPreviewWindowModel();

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#11110f",
        color: "#f2efe8",
        font: "600 15px/1.5 sans-serif",
      }}
    >
      {error ? `Print preview failed: ${error}` : "Preparing print preview..."}
    </main>
  );
}

export function mountPrintPreviewWindow(root: HTMLElement): void {
  createRoot(root).render(
    <React.StrictMode>
      <PrintPreviewWindow />
    </React.StrictMode>,
  );
}
