import { configurePdfJs } from "@rightkit/pdf-ui";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// All native & browser PDF entry points use the same bundled, offline worker URL.
configurePdfJs({ workerSrc: workerUrl });
