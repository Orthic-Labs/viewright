import { configurePdfJs } from "@rightkit/pdf-ui";
import workerUrl from "@rightkit/pdf-ui/worker?url";

// All native & browser PDF entry points use the same bundled, offline worker URL.
configurePdfJs({ workerSrc: workerUrl });
