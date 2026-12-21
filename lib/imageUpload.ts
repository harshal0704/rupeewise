/**
 * Client-side image helpers for profile avatars and document uploads.
 * Infers missing MIME types on mobile/Linux browsers and downscales avatars
 * to crisp 512x512 WebP/JPEG so uploads succeed quickly on any network.
 */

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  csv: 'text/csv',
};

export function inferMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return EXT_TO_MIME[ext] || file.type || 'application/octet-stream';
}

export function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}

export async function prepareAvatarUpload(file: File): Promise<{
  dataUrl: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  filename: string;
}> {
  const mime = inferMimeType(file);
  if (!mime.startsWith('image/')) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image is too large. Please pick one under 15 MB.');
  }

  const rawDataUrl = await fileToDataUrl(file);
  const canCanvas =
    typeof document !== 'undefined' && typeof document.createElement === 'function';

  if (!canCanvas) {
    const safeType =
      mime === 'image/png' || mime === 'image/webp' ? mime : 'image/jpeg';
    return { dataUrl: rawDataUrl, contentType: safeType, filename: file.name || 'avatar.jpg' };
  }

  const img = await loadImage(rawDataUrl);
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const safeType =
      mime === 'image/png' || mime === 'image/webp' ? mime : 'image/jpeg';
    return { dataUrl: rawDataUrl, contentType: safeType, filename: file.name || 'avatar.jpg' };
  }

  ctx.drawImage(img, 0, 0, width, height);
  const prefersWebp = canvas.toDataURL('image/webp', 0.84).startsWith('data:image/webp');
  const contentType: 'image/webp' | 'image/jpeg' = prefersWebp ? 'image/webp' : 'image/jpeg';
  const dataUrl = canvas.toDataURL(contentType, 0.84);
  const ext = contentType === 'image/webp' ? 'webp' : 'jpg';
  const baseName = (file.name || 'avatar').replace(/\.[^.]+$/, '') || 'avatar';

  return { dataUrl, contentType, filename: `${baseName}.${ext}` };
}