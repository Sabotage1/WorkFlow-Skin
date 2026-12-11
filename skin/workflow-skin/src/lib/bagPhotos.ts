import { MAX_BAG_PHOTO_LENGTH } from "./bags";

const JPEG_PREFIX = "data:image/jpeg;base64,";
const MAX_SCAN_SIZE = 1600;
export type FrontLabelBox = [top: number, left: number, bottom: number, right: number];

function renderJpeg(
  source: CanvasImageSource, width: number, height: number, limit: number, quality: number, maxLength: number,
  left = 0, top = 0
): string {
  if (width < 1 || height < 1) throw new Error("The photo is not ready yet.");
  const scale = Math.min(1, limit / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot create a bag photo.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, left, top, width, height, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL("image/jpeg", quality);
  if (data.length > maxLength || !data.startsWith(JPEG_PREFIX)) throw new Error("Could not prepare that photo.");
  return data;
}

export function bagPhoto(source: CanvasImageSource, width: number, height: number): string {
  const size = Math.min(width, height);
  return renderJpeg(source, size, size, 320, 0.78, MAX_BAG_PHOTO_LENGTH, (width - size) / 2, (height - size) / 2);
}

export function scanPhoto(source: CanvasImageSource, width: number, height: number, maxLength = 2_500_000): string {
  return renderJpeg(source, width, height, MAX_SCAN_SIZE, 0.83, maxLength);
}

export async function readBagImage<T>(file: File, render: (image: HTMLImageElement, width: number, height: number) => T): Promise<T> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return render(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function cropFrontLabel(front: string, [top, left, bottom, right]: FrontLabelBox): Promise<string> {
  const image = new Image();
  image.src = front;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  return renderJpeg(image, (right - left) * width / 1000, (bottom - top) * height / 1000, 320, 0.78,
    MAX_BAG_PHOTO_LENGTH, left * width / 1000, top * height / 1000);
}
