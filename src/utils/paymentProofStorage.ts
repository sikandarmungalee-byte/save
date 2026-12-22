import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, isFirestoreOfflineError, OperationType } from '../lib/firebase';

export interface PaymentProofAttachment {
  submissionId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedAt: string;
}

const ALLOWED_PROOF_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_STORED_DATA_URL_CHARS = 780_000; // Safely below Firestore's 1 MiB document limit
const MAX_RAW_PDF_BYTES = 550_000;
const LOCAL_CACHE_PREFIX = 'savoure_pop_proof_v1_';

export function isAllowedProofDataUrl(dataUrl: string): boolean {
  if (typeof dataUrl !== 'string') return false;
  return (
    dataUrl.startsWith('data:image/jpeg;base64,') ||
    dataUrl.startsWith('data:image/png;base64,') ||
    dataUrl.startsWith('data:image/webp;base64,') ||
    dataUrl.startsWith('data:application/pdf;base64,')
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read the selected proof of payment file.'));
    reader.readAsDataURL(file);
  });
}

function compressImageDataUrl(dataUrl: string, maxDimension = 1400, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let compressed = canvas.toDataURL('image/jpeg', quality);
        if (compressed.length > MAX_STORED_DATA_URL_CHARS) {
          compressed = canvas.toDataURL('image/jpeg', 0.58);
        }
        resolve(compressed);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Could not process the selected image. Please upload a JPG, PNG, WebP, or PDF file.'));
    img.src = dataUrl;
  });
}

export async function preparePaymentProofFile(file: File): Promise<{
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}> {
  const mime = (file.type || '').toLowerCase();
  const safeName = (file.name || 'proof-of-payment')
    .replace(/[^\w.\-\s()]/g, '_')
    .slice(0, 120);

  if (!ALLOWED_PROOF_MIME_TYPES.has(mime)) {
    throw new Error('Unsupported file format. Please upload a JPG, PNG, WebP photo/screenshot, or a PDF proof of payment.');
  }

  if (mime === 'application/pdf') {
    if (file.size > MAX_RAW_PDF_BYTES) {
      throw new Error(
        'PDF file is too large (max 550 KB). Please upload a smaller bank POP PDF or a clear screenshot/photo of the payment confirmation.'
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    if (!isAllowedProofDataUrl(dataUrl) || dataUrl.length > MAX_STORED_DATA_URL_CHARS) {
      throw new Error('PDF proof of payment exceeds cloud storage limit. Please attach a screenshot/photo or smaller PDF.');
    }
    return {
      fileName: safeName,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      dataUrl,
    };
  }

  // Image proof — compress automatically so phone screenshots/photos stay crisp & fast in Firestore
  const rawDataUrl = await readFileAsDataUrl(file);
  const compressedDataUrl = await compressImageDataUrl(rawDataUrl);
  if (!isAllowedProofDataUrl(compressedDataUrl) || compressedDataUrl.length > MAX_STORED_DATA_URL_CHARS) {
    throw new Error('Image is still too large after compression. Please crop or take a standard screenshot.');
  }

  const approxBytes = Math.round((compressedDataUrl.length * 3) / 4);
  return {
    fileName: safeName,
    mimeType: 'image/jpeg',
    sizeBytes: approxBytes,
    dataUrl: compressedDataUrl,
  };
}

export async function savePaymentProof(attachment: PaymentProofAttachment): Promise<void> {
  const safeId = attachment.submissionId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || !isAllowedProofDataUrl(attachment.dataUrl)) {
    throw new Error('Invalid proof of payment attachment.');
  }

  // 1. Save to dedicated Firestore document (keeps erp/main compact and well below 1 MiB)
  try {
    await setDoc(doc(db, 'merchant_payment_proofs', safeId), {
      submissionId: safeId,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      dataUrl: attachment.dataUrl,
      uploadedAt: attachment.uploadedAt,
    });
  } catch (err: any) {
    if (isFirestoreOfflineError(err)) {
      console.warn('[POP Storage] Firestore offline; caching proof locally.');
    } else {
      handleFirestoreError(err, OperationType.WRITE, `merchant_payment_proofs/${safeId}`);
    }
  }

  // 2. Local cache fallback for instant offline/same-device viewing
  try {
    localStorage.setItem(`${LOCAL_CACHE_PREFIX}${safeId}`, JSON.stringify(attachment));
  } catch {
    // Ignore localStorage quota exceeded — Firestore holds the authoritative copy
  }
}

export async function loadPaymentProof(submissionId: string): Promise<PaymentProofAttachment | null> {
  const safeId = (submissionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;

  // 1. Try authoritative Firestore document first
  try {
    const snap = await getDoc(doc(db, 'merchant_payment_proofs', safeId));
    if (snap.exists()) {
      const data = snap.data() as PaymentProofAttachment;
      if (data && isAllowedProofDataUrl(data.dataUrl)) {
        return data;
      }
    }
  } catch (err: any) {
    if (!isFirestoreOfflineError(err)) {
      handleFirestoreError(err, OperationType.GET, `merchant_payment_proofs/${safeId}`);
    }
  }

  // 2. Fallback to local cache
  try {
    const cached = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${safeId}`);
    if (cached) {
      const parsed = JSON.parse(cached) as PaymentProofAttachment;
      if (parsed && isAllowedProofDataUrl(parsed.dataUrl)) {
        return parsed;
      }
    }
  } catch {}

  return null;
}
