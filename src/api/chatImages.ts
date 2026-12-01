import { api } from './client';

/** Images in chat: attached by the person, or made by Athena. */
export interface ChatImage {
  uuid: string;
  kind: 'upload' | 'made' | 'mask';
  status: 'ready' | 'working' | 'failed' | 'deleted';
  width: number | null;
  height: number | null;
  name: string | null;
  created_at: string;
  /** Changes with each partial picture while one is being made. */
  preview?: string;
  /** What she asked the artist for. */
  brief?: string;
  error?: string;
  mine?: boolean;
}

export const SHAPES = [
  ['auto', 'Any shape'],
  ['square', 'Square'],
  ['landscape', 'Landscape'],
  ['portrait', 'Portrait'],
  ['wide', 'Wide'],
  ['tall', 'Tall'],
] as const;
export const QUALITIES = [
  ['auto', 'Auto quality'],
  ['low', 'Draft'],
  ['medium', 'Medium'],
  ['high', 'Best'],
] as const;

/** The composer's image mode: make an image from this message, like so. */
export interface ImageMode {
  shape: (typeof SHAPES)[number][0];
  quality: (typeof QUALITIES)[number][0];
  count: number;
  transparent: boolean;
}

export const DEFAULT_IMAGE_MODE: ImageMode = { shape: 'auto', quality: 'auto', count: 1, transparent: false };

const base = '/api/v1/chat-images';
const at = (uuid: string) => `${base}/${encodeURIComponent(uuid)}`;

export const chatImagesApi = {
  upload: (body: { imageBase64: string; kind?: 'upload' | 'mask'; width: number; height: number; name?: string }) =>
    api.post<{ image: ChatImage }>(base, body).then((r) => r.image),
  read: (uuid: string) => api.get<{ image: ChatImage }>(at(uuid)).then((r) => r.image),
  retry: (uuid: string) => api.post<{ image: ChatImage }>(`${at(uuid)}/retry`).then((r) => r.image),
  remove: (uuid: string) => api.del<{ ok: boolean }>(at(uuid)),
  library: (before?: string) =>
    api.get<{ images: ChatImage[] }>(`${base}${before ? `?before=${encodeURIComponent(before)}` : ''}`).then((r) => r.images),
  file: (uuid: string, preview?: string) => api.blob(`${at(uuid)}/file${preview ? `?preview=${encodeURIComponent(preview)}` : ''}`),
};

/**
 * Finished pictures, kept as object URLs so scrolling and reopening don't
 * download them again. An <img src> can't carry the client header, so every
 * image is fetched as a blob. Bounded: the oldest is dropped.
 */
const KEEP = 60;
const kept = new Map<string, Promise<string>>();

function release(uuid: string) {
  const url = kept.get(uuid);
  kept.delete(uuid);
  // Anything still on screen has the picture decoded already.
  void url?.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
}

export function imageUrl(uuid: string): Promise<string> {
  const hit = kept.get(uuid);
  if (hit) {
    kept.delete(uuid);
    kept.set(uuid, hit);
    return hit;
  }
  const made = chatImagesApi.file(uuid).then((b) => URL.createObjectURL(b));
  kept.set(uuid, made);
  made.catch(() => { if (kept.get(uuid) === made) kept.delete(uuid); });
  if (kept.size > KEEP) release(kept.keys().next().value as string);
  return made;
}

export const forgetImageUrl = release;

const MAX_EDGE = 2048;
const MAX_PASSTHROUGH = 4 * 1024 * 1024;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('That image could not be read.'))), type, quality)
  );

export const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('That image could not be read.'));
    reader.readAsDataURL(blob);
  });

/**
 * Ready a file for sending. A screenshot stays PNG, so its text stays sharp;
 * a photo is redrawn as JPEG, which also drops where it was taken.
 */
export async function prepareImage(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('That isn’t an image this browser can read. Try a PNG or JPEG.');
  });
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    if (file.type === 'image/png' && scale === 1 && file.size <= MAX_PASSTHROUGH) return { blob: file, width, height };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (file.type !== 'image/jpeg') {
      const png = await toBlob(canvas, 'image/png');
      if (png.size <= MAX_PASSTHROUGH) return { blob: png, width, height };
      // JPEG has no transparency; without this it would come out black.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
    }
    return { blob: await toBlob(canvas, 'image/jpeg', 0.92), width, height };
  } finally {
    bitmap.close();
  }
}

export async function uploadImage(file: File): Promise<ChatImage> {
  const { blob, width, height } = await prepareImage(file);
  return chatImagesApi.upload({ imageBase64: await blobToBase64(blob), width, height, name: file.name });
}
