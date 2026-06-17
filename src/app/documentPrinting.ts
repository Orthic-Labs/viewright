// Print loads PDF bytes from the revocable stream URL into a same-origin blob iframe. One transient
// load on explicit print only.
export async function printPdf(assetUrl: string) {
  let objUrl: string;
  try {
    objUrl = URL.createObjectURL(await fetch(assetUrl).then((r) => r.blob()));
  } catch {
    return;
  }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0;";
  iframe.src = objUrl;
  const cleanup = () => {
    URL.revokeObjectURL(objUrl);
    iframe.remove();
  };
  // Fallback timer for WebView2 combos where afterprint never fires.
  const fallback = setTimeout(cleanup, 90_000);
  iframe.onload = () => {
    try {
      iframe.contentWindow?.addEventListener("afterprint", () => {
        clearTimeout(fallback);
        cleanup();
      }, { once: true });
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      clearTimeout(fallback);
      cleanup();
    }
  };
  document.body.appendChild(iframe);
}
