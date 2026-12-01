import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadImage, type ChatImage, type ImageMode } from '../api/chatImages';

/** An image waiting in the composer. */
export interface DraftImage {
  key: string;
  url: string;
  name: string;
  status: 'uploading' | 'ready' | 'failed';
  error?: string;
  image?: ChatImage;
}

const MAX_IMAGES = 8;

/** Image files from a paste or a drop. */
export function imageFiles(data: DataTransfer | null): File[] {
  return Array.from(data?.files || []).filter((f) => f.type.startsWith('image/'));
}

/**
 * What the composer is holding besides words: attached images, uploaded as
 * soon as they are added so sending is instant, and the image mode.
 */
export function useImageDraft() {
  const [images, setImages] = useState<DraftImage[]>([]);
  const [mode, setMode] = useState<ImageMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const count = useRef(0);
  count.current = images.length;
  const held = useRef(images);
  held.current = images;
  useEffect(() => () => held.current.forEach((i) => i.url.startsWith('blob:') && URL.revokeObjectURL(i.url)), []);

  const start = useCallback((key: string, file: File) => {
    uploadImage(file).then(
      (image) => setImages((all) => all.map((i) => (i.key === key ? { ...i, status: 'ready', image } : i))),
      (err) => setImages((all) => all.map((i) => (i.key === key ? { ...i, status: 'failed', error: (err as Error).message || 'Upload failed.' } : i)))
    );
  }, []);

  const add = useCallback((files: File[]) => {
    setError(null);
    const room = MAX_IMAGES - count.current;
    if (files.length > room) setError(`Up to ${MAX_IMAGES} images in one message.`);
    const taken = files.slice(0, Math.max(0, room)).map((file) => ({ file, key: crypto.randomUUID() }));
    count.current += taken.length;
    setImages((all) => [
      ...all,
      ...taken.map(({ file, key }) => ({ key, url: URL.createObjectURL(file), name: file.name || 'image', status: 'uploading' as const })),
    ]);
    taken.forEach(({ file, key }) => start(key, file));
  }, [start]);

  /** Use an image that is already in the chat again. */
  const reuse = useCallback((image: ChatImage, url: string) => {
    setError(null);
    setImages((all) => all.some((i) => i.image?.uuid === image.uuid) || all.length >= MAX_IMAGES
      ? all
      : [...all, { key: image.uuid, url: '', name: image.name || 'image', status: 'ready', image }]);
    // Its own copy of the URL: the shared one can be released while this waits.
    void fetch(url).then((r) => r.blob()).then((b) => {
      const own = URL.createObjectURL(b);
      setImages((all) => all.map((i) => (i.key === image.uuid ? { ...i, url: own } : i)));
    }).catch(() => undefined);
  }, []);

  const remove = useCallback((key: string) => {
    setError(null);
    const gone = held.current.find((i) => i.key === key);
    if (gone?.url.startsWith('blob:')) URL.revokeObjectURL(gone.url);
    setImages((all) => all.filter((i) => i.key !== key));
  }, []);

  /** Empty the composer, and put it back if the send fails. */
  const take = useCallback(() => {
    // One still uploading (a message spoken meanwhile) waits for the next message.
    const taken = { images: held.current.filter((i) => i.status !== 'uploading'), mode };
    setImages((all) => all.filter((i) => !taken.images.includes(i)));
    setMode(null);
    setError(null);
    return {
      uuids: taken.images.flatMap((i) => (i.status === 'ready' && i.image ? [i.image.uuid] : [])),
      mode: taken.mode,
      restore: () => { setImages((all) => [...taken.images, ...all]); setMode(taken.mode); },
      done: () => taken.images.forEach((i) => i.url.startsWith('blob:') && URL.revokeObjectURL(i.url)),
    };
  }, [mode]);

  return {
    images, mode, setMode, error, setError, add, reuse, remove, take,
    ready: images.filter((i) => i.status === 'ready').length,
    uploading: images.some((i) => i.status === 'uploading'),
  };
}

export type ImageDraft = ReturnType<typeof useImageDraft>;
