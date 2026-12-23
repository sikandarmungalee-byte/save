/**
 * Safe client-side image compression helper for Cloud Firestore storage.
 * Enforces an image MIME allowlist and automatically downscales & compresses
 * logos and receipt/slip photos so the main ERP cloud document stays compact
 * and safely below Firestore's 1 MiB document size limit.
 */

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  maxDataUrlChars?: number;
  preferPngForTransparency?: boolean;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image. Please upload a valid JPG, PNG, or WebP file.'));
    img.src = src;
  });
}

export async function compressImageFileForCloud(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    throw new Error('Please upload a JPG, PNG, or WebP image file.');
  }

  const maxDimension = options.maxDimension ?? 900;
  const initialQuality = options.quality ?? 0.72;
  const maxDataUrlChars = options.maxDataUrlChars ?? 95_000; // ~70 KB binary

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  let width = img.naturalWidth || img.width || maxDimension;
  let height = img.naturalHeight || img.height || maxDimension;

  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * maxDimension) / width));
      width = maxDimension;
    } else {
      width = Math.max(1, Math.round((width * maxDimension) / height));
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    if (rawDataUrl.length <= maxDataUrlChars) return rawDataUrl;
    throw new Error('Image is too large for cloud storage. Please choose a smaller image.');
  }

  // Try preserving transparency for PNG logos if requested and still small enough
  if (options.preferPngForTransparency && mime === 'image/png') {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const pngData = canvas.toDataURL('image/png');
    if (pngData.length <= maxDataUrlChars) {
      return pngData;
    }
  }

  // Fill crisp white background and encode as optimized JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = initialQuality;
  let result = canvas.toDataURL('image/jpeg', quality);

  while (result.length > maxDataUrlChars && quality > 0.35) {
    quality = Math.max(0.35, Number((quality - 0.12).toFixed(2)));
    result = canvas.toDataURL('image/jpeg', quality);
  }

  // If still above budget, downscale dimensions once more
  if (result.length > maxDataUrlChars) {
    const scale = 0.65;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx2 = canvas.getContext('2d');
    if (ctx2) {
      ctx2.fillStyle = '#FFFFFF';
      ctx2.fillRect(0, 0, canvas.width, canvas.height);
      ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
      result = canvas.toDataURL('image/jpeg', 0.52);
    }
  }

  if (result.length > maxDataUrlChars * 1.35) {
    throw new Error('Image is still too large for cloud sync after compression. Please crop or use a smaller photo.');
  }

  return result;
}
