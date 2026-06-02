import * as pdfjs from "pdfjs-dist";

type PdfPageWithObjectCache = pdfjs.PDFPageProxy & {
  objs?: {
    get(name: string): unknown;
    get(name: string, callback: (value: unknown) => void): void;
  };
};

type PdfImageObject = {
  width: number;
  height: number;
  kind: number;
  data: Uint8ClampedArray | Uint8Array;
};

const IMAGE_KIND_GRAYSCALE_1BPP = 1;
const IMAGE_KIND_RGB_24BPP = 2;
const IMAGE_KIND_RGBA_32BPP = 3;

function canvasLooksBlank(canvas: HTMLCanvasElement): boolean {
  const probe = document.createElement("canvas");
  probe.width = 32;
  probe.height = 32;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  if (!probeCtx) return false;
  probeCtx.drawImage(canvas, 0, 0, probe.width, probe.height);
  const pixels = probeCtx.getImageData(0, 0, probe.width, probe.height).data;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] < 245 || pixels[i + 1] < 245 || pixels[i + 2] < 245) return false;
  }
  return true;
}

function isImageOnlyOperatorList(operatorList: Awaited<ReturnType<pdfjs.PDFPageProxy["getOperatorList"]>>): string | null {
  let imageName: string | null = null;
  const allowed = new Set<number>([
    pdfjs.OPS.dependency,
    pdfjs.OPS.paintImageXObject,
    pdfjs.OPS.restore,
    pdfjs.OPS.save,
    pdfjs.OPS.setGState,
    pdfjs.OPS.transform,
  ]);

  for (let i = 0; i < operatorList.fnArray.length; i += 1) {
    const op = operatorList.fnArray[i];
    if (op === pdfjs.OPS.paintImageXObject) {
      const name = operatorList.argsArray[i]?.[0];
      if (imageName || typeof name !== "string") return null;
      imageName = name;
      continue;
    }
    if (!allowed.has(op)) return null;
  }

  return imageName;
}

async function getPdfImageObject(page: PdfPageWithObjectCache, name: string): Promise<PdfImageObject | null> {
  if (!page.objs) return null;
  const cached = page.objs.get(name);
  if (cached && typeof cached === "object") return cached as PdfImageObject;
  const loaded = await new Promise<unknown>((resolve) => page.objs?.get(name, resolve));
  return loaded && typeof loaded === "object" ? (loaded as PdfImageObject) : null;
}

function imageObjectToCanvas(image: PdfImageObject): HTMLCanvasElement | null {
  const { width, height, kind, data } = image;
  if (!width || !height || !data) return null;

  const rgba = new Uint8ClampedArray(width * height * 4);
  if (kind === IMAGE_KIND_GRAYSCALE_1BPP) {
    const rowBytes = Math.ceil(width / 8);
    for (let y = 0; y < height; y += 1) {
      const row = y * rowBytes;
      for (let x = 0; x < width; x += 1) {
        const bit = (data[row + (x >> 3)] >> (7 - (x & 7))) & 1;
        const value = bit ? 255 : 0;
        const out = (y * width + x) * 4;
        rgba[out] = value;
        rgba[out + 1] = value;
        rgba[out + 2] = value;
        rgba[out + 3] = 255;
      }
    }
  } else if (kind === IMAGE_KIND_RGB_24BPP) {
    for (let i = 0, out = 0; i < data.length && out < rgba.length; i += 3, out += 4) {
      rgba[out] = data[i];
      rgba[out + 1] = data[i + 1];
      rgba[out + 2] = data[i + 2];
      rgba[out + 3] = 255;
    }
  } else if (kind === IMAGE_KIND_RGBA_32BPP) {
    rgba.set(data.subarray(0, rgba.length));
  } else {
    return null;
  }

  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  source.getContext("2d")?.putImageData(new ImageData(rgba, width, height), 0, 0);
  return source;
}

function drawSourceToPageCanvas(source: HTMLCanvasElement, target: HTMLCanvasElement, rotation: number): void {
  const ctx = target.getContext("2d");
  if (!ctx) return;
  const w = target.width;
  const h = target.height;
  const normalized = ((rotation % 360) + 360) % 360;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, w, h);
  if (normalized === 90) {
    ctx.translate(w, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(source, 0, 0, h, w);
  } else if (normalized === 180) {
    ctx.translate(w, h);
    ctx.rotate(Math.PI);
    ctx.drawImage(source, 0, 0, w, h);
  } else if (normalized === 270) {
    ctx.translate(0, h);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(source, 0, 0, h, w);
  } else {
    ctx.drawImage(source, 0, 0, w, h);
  }
  ctx.restore();
}

export async function repaintBlankImageOnlyPdfPage({
  page,
  canvas,
  rotation,
}: {
  page: pdfjs.PDFPageProxy;
  canvas: HTMLCanvasElement;
  rotation: number;
}): Promise<boolean> {
  if (!canvasLooksBlank(canvas)) return false;
  const operatorList = await page.getOperatorList();
  const imageName = isImageOnlyOperatorList(operatorList);
  if (!imageName) return false;
  const image = await getPdfImageObject(page as PdfPageWithObjectCache, imageName);
  if (!image) return false;
  const source = imageObjectToCanvas(image);
  if (!source) return false;
  drawSourceToPageCanvas(source, canvas, rotation);
  return !canvasLooksBlank(canvas);
}
