import type { getCurrentImgDataFunction } from "react-filerobot-image-editor";

export type ImageSaveExtension = "png" | "jpeg" | "webp";

export interface ImageSavePayload {
  buffer: ArrayBuffer;
  extension: ImageSaveExtension;
  mime: string;
  dataUrl?: string;
}

export type ImageSaveFunction = (outputExt?: ImageSaveExtension) => Promise<ImageSavePayload | null>;

const BROWSER_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "ico", "avif"]);
const EDITABLE_OUTPUTS: Record<string, ImageSaveExtension> = {
  png: "png",
  jpg: "jpeg",
  jpeg: "jpeg",
  webp: "webp",
};

function extOf(path: string): string {
  return path.split(".").pop()?.toLowerCase() ?? "";
}

function stemOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  return base.replace(/\.[^.]+$/, "");
}

export function isBrowserImagePath(path: string): boolean {
  return BROWSER_IMAGE_EXTS.has(extOf(path));
}

export function editableImageOutputForPath(path: string): ImageSaveExtension | null {
  return EDITABLE_OUTPUTS[extOf(path)] ?? null;
}

export function imageMimeFromPath(path: string): string | null {
  switch (extOf(path)) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "bmp":
      return "image/bmp";
    case "svg":
      return "image/svg+xml";
    case "ico":
      return "image/x-icon";
    case "avif":
      return "image/avif";
    default:
      return null;
  }
}

export function mimeForOutputExtension(ext: ImageSaveExtension): string {
  return ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
}

export function defaultImageSaveName(path: string): string {
  const output = editableImageOutputForPath(path);
  const ext = output === "jpeg" ? extOf(path) || "jpg" : output ?? "png";
  return `${stemOf(path)}-edited.${ext}`;
}

export function ensureImageOutputPath(path: string, outputExt: ImageSaveExtension): string {
  if (editableImageOutputForPath(path)) return path;
  const ext = outputExt === "jpeg" ? "jpg" : outputExt;
  return `${path}.${ext}`;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function dataUrlToArrayBuffer(dataUrl: string): Promise<ArrayBuffer> {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return base64ToArrayBuffer(dataUrl);
  return base64ToArrayBuffer(dataUrl.slice(comma + 1));
}

export async function canvasToArrayBuffer(canvas: HTMLCanvasElement, mime: string, quality = 0.92): Promise<ArrayBuffer> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not export image canvas"))), mime, quality);
  });
  return blob.arrayBuffer();
}

export async function exportFilerobotImage(
  getImageData: getCurrentImgDataFunction,
  sourcePath: string,
  outputExt = editableImageOutputForPath(sourcePath) ?? "png",
): Promise<ImageSavePayload> {
  const extension = outputExt;
  const mime = mimeForOutputExtension(extension);
  const { imageData, hideLoadingSpinner } = getImageData(
    {
      name: stemOf(sourcePath),
      extension,
      quality: extension === "jpeg" ? 0.92 : undefined,
    },
    2,
    true,
  );
  try {
    if (imageData.imageBase64) {
      return { buffer: await dataUrlToArrayBuffer(imageData.imageBase64), extension, mime, dataUrl: imageData.imageBase64 };
    }
    if (imageData.imageCanvas) {
      return { buffer: await canvasToArrayBuffer(imageData.imageCanvas, mime), extension, mime };
    }
    throw new Error("image editor did not return image bytes");
  } finally {
    hideLoadingSpinner?.();
  }
}
