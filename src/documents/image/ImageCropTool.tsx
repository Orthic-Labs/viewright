import type { ReactEventHandler } from "react";
import ReactCrop, { type PercentCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import type { CropRect } from "./nativeImageEdit";
import type { ImageSize } from "./imageViewerState";

interface Props {
  src: string;
  imageSize: ImageSize;
  crop: CropRect;
  aspect: number | null;
  filter: string;
  onImageLoad: ReactEventHandler<HTMLImageElement>;
  onChange: (crop: CropRect) => void;
}

export function defaultCrop(size: ImageSize, aspect: number | null = null): CropRect {
  let width = size.width * 0.82;
  let height = aspect ? width / aspect : size.height * 0.82;
  if (height > size.height * 0.82) {
    height = size.height * 0.82;
    width = aspect ? height * aspect : width;
  }
  return clampCrop(
    {
      x: (size.width - width) / 2,
      y: (size.height - height) / 2,
      width,
      height,
    },
    size,
  );
}

export function ImageCropTool({ src, imageSize, crop, aspect, filter, onImageLoad, onChange }: Props) {
  const percentCrop = toPercentCrop(crop, imageSize);
  return (
    <ReactCrop
      crop={percentCrop}
      aspect={aspect ?? undefined}
      keepSelection
      minWidth={24}
      minHeight={24}
      ruleOfThirds
      onChange={(_, percent) => onChange(fromPercentCrop(percent, imageSize))}
      className="vr-image-crop block"
      style={{ width: imageSize.width, height: imageSize.height }}
    >
      <img
        src={src}
        alt=""
        className="block select-none"
        style={{ filter, imageRendering: "auto", width: imageSize.width, height: imageSize.height }}
        draggable={false}
        onLoad={onImageLoad}
      />
    </ReactCrop>
  );
}

function toPercentCrop(crop: CropRect, image: ImageSize): PercentCrop {
  return {
    unit: "%",
    x: (crop.x / image.width) * 100,
    y: (crop.y / image.height) * 100,
    width: (crop.width / image.width) * 100,
    height: (crop.height / image.height) * 100,
  };
}

function fromPercentCrop(crop: PercentCrop, image: ImageSize): CropRect {
  return clampCrop(
    {
      x: (crop.x / 100) * image.width,
      y: (crop.y / 100) * image.height,
      width: (crop.width / 100) * image.width,
      height: (crop.height / 100) * image.height,
    },
    image,
  );
}

function clampCrop(crop: CropRect, image: ImageSize): CropRect {
  const width = Math.min(image.width, Math.max(1, Math.round(crop.width)));
  const height = Math.min(image.height, Math.max(1, Math.round(crop.height)));
  return {
    x: Math.min(image.width - width, Math.max(0, Math.round(crop.x))),
    y: Math.min(image.height - height, Math.max(0, Math.round(crop.y))),
    width,
    height,
  };
}
