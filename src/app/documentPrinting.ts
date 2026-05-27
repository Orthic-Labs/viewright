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
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  iframe.src = objUrl;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      URL.revokeObjectURL(objUrl);
      iframe.remove();
    }, 60000);
  };
  document.body.appendChild(iframe);
}

