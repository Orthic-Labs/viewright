import { openExternal } from "../../state/tauriBridge";

/**
 * The live navigation callbacks the link service delegates to. Held behind a ref by the viewer so
 * the service object itself stays stable across renders (renderPage's dependency list must not
 * grow — recreating it tears down and re-rasterizes every visible page).
 */
export interface PdfLinkActions {
  goToDest: (dest: string | unknown[] | null) => void;
  goToPage: (n: number) => void;
  currentPage: () => number;
  pagesCount: () => number;
}

// PDF link URLs are untrusted document content. The Rust `open_external` command allowlists
// http(s)/mailto, but the browser/QA build falls back to window.open — so the same gate must also
// live on this side of the boundary (a javascript: URL through window.open executes in-page).
const SAFE_EXTERNAL_URL = /^(?:https?:|mailto:)/i;

/**
 * Minimal IPDFLinkService implementation for pdf.js's AnnotationLayer. Covers the surface the
 * layer actually calls (verified against pdfjs-dist 6.1.200): external URL links, internal
 * destination links, and page-navigation named actions. Attachments, optional-content state, and
 * sandboxed scripting are deliberate no-ops.
 */
export function createPdfLinkService(actions: PdfLinkActions) {
  return {
    // Optional-chained by pdf.js everywhere it appears; null disables scripting/presentation events.
    eventBus: null,
    externalLinkEnabled: true,
    isInPresentationMode: false,

    // Internal links get their real behavior from the click handler pdf.js installs (it calls
    // goToDestination and returns false); the href only exists so the element is a focusable anchor.
    getDestinationHash: (_dest: unknown): string => "#",
    getAnchorUrl: (_hash: string): string => "#",

    addLinkAttributes(link: HTMLAnchorElement, url: string, _newWindow?: boolean): void {
      // Never put the document-supplied URL in href: in a webview, ctrl/middle-click would navigate
      // the app shell itself, bypassing the click handler. The URL lives only in the tooltip + handler.
      link.href = "#";
      link.title = url;
      link.rel = "noopener noreferrer";
      const open = (e: Event) => {
        e.preventDefault();
        if (SAFE_EXTERNAL_URL.test(url)) void openExternal(url);
      };
      link.addEventListener("click", open);
      link.addEventListener("auxclick", open);
    },

    goToDestination(dest: string | unknown[] | null): void {
      actions.goToDest(dest);
    },

    goToPage(n: number): void {
      actions.goToPage(n);
    },

    executeNamedAction(action: string): void {
      switch (action) {
        case "NextPage":
          actions.goToPage(actions.currentPage() + 1);
          break;
        case "PrevPage":
          actions.goToPage(actions.currentPage() - 1);
          break;
        case "FirstPage":
          actions.goToPage(1);
          break;
        case "LastPage":
          actions.goToPage(actions.pagesCount());
          break;
        default:
          // GoBack/GoForward (no history model), Print, SaveAs, Find: ignored in a viewer.
          break;
      }
    },

    executeSetOCGState(_action: unknown): void {},

    // Only reached from attachment-link clicks; returning null makes them inert instead of throwing.
    getAttachmentContent: async (_id: string): Promise<null> => null,
  };
}

export type PdfLinkService = ReturnType<typeof createPdfLinkService>;
