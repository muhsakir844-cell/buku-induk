const MAX_DATA_URL_LENGTH = 42000;
const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
    img.src = src;
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Resize and compress a student passport photo in-browser so it fits comfortably
 * inside Firestore's compact document budget (< 42 KB data URI).
 */
export async function compressStudentPhoto(file: File): Promise<string> {
  if (!ALLOWED_MIME.includes(file.type.toLowerCase())) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file foto maksimal 10 MB.');
  }

  const rawUrl = await readAsDataUrl(file);
  const img = await loadImage(rawUrl);

  const attempts: Array<{ maxW: number; maxH: number; quality: number }> = [
    { maxW: 240, maxH: 320, quality: 0.78 },
    { maxW: 210, maxH: 280, quality: 0.7 },
    { maxW: 180, maxH: 240, quality: 0.62 },
    { maxW: 150, maxH: 200, quality: 0.52 },
    { maxW: 120, maxH: 160, quality: 0.45 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');

  for (const { maxW, maxH, quality } of attempts) {
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= MAX_DATA_URL_LENGTH) {
      return out;
    }
  }

  throw new Error('Foto terlalu kompleks untuk dikompresi. Coba gunakan pasfoto dengan latar polos.');
}

export type SchoolAssetMode = 'logo' | 'principal_photo' | 'principal_signature' | 'school_stamp';

/**
 * Resize and compress a school visual asset (logo, principal photo, signature, stamp)
 * so it fits comfortably inside Firestore (< 42 KB data URI).
 * Logos, signatures, and stamps attempt transparent WebP/PNG first before falling back to JPEG.
 */
export async function compressSchoolAsset(file: File, mode: SchoolAssetMode): Promise<string> {
  if (mode === 'principal_photo') {
    return compressStudentPhoto(file);
  }

  if (!ALLOWED_MIME.includes(file.type.toLowerCase())) {
    throw new Error('Format gambar harus JPG, PNG, atau WebP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file gambar maksimal 10 MB.');
  }

  const rawUrl = await readAsDataUrl(file);
  const img = await loadImage(rawUrl);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');

  const isSignature = mode === 'principal_signature';
  const transparentAttempts: Array<{ maxW: number; maxH: number; mime: string; quality?: number }> = isSignature
    ? [
        { maxW: 320, maxH: 140, mime: 'image/webp', quality: 0.85 },
        { maxW: 260, maxH: 110, mime: 'image/png' },
        { maxW: 220, maxH: 96, mime: 'image/webp', quality: 0.72 },
        { maxW: 180, maxH: 80, mime: 'image/png' },
      ]
    : mode === 'school_stamp'
      ? [
          { maxW: 220, maxH: 220, mime: 'image/webp', quality: 0.84 },
          { maxW: 180, maxH: 180, mime: 'image/png' },
          { maxW: 160, maxH: 160, mime: 'image/webp', quality: 0.72 },
          { maxW: 132, maxH: 132, mime: 'image/png' },
        ]
      : [
          { maxW: 240, maxH: 240, mime: 'image/webp', quality: 0.86 },
          { maxW: 192, maxH: 192, mime: 'image/png' },
          { maxW: 180, maxH: 180, mime: 'image/webp', quality: 0.74 },
          { maxW: 144, maxH: 144, mime: 'image/png' },
        ];

  for (const { maxW, maxH, mime, quality } of transparentAttempts) {
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL(mime, quality);
    if (out.startsWith(`data:${mime}`) && out.length <= MAX_DATA_URL_LENGTH) {
      return out;
    }
  }

  const jpegAttempts: Array<{ maxW: number; maxH: number; quality: number }> = isSignature
    ? [
        { maxW: 260, maxH: 110, quality: 0.78 },
        { maxW: 200, maxH: 88, quality: 0.65 },
        { maxW: 160, maxH: 72, quality: 0.5 },
      ]
    : [
        { maxW: 220, maxH: 220, quality: 0.8 },
        { maxW: 180, maxH: 180, quality: 0.7 },
        { maxW: 150, maxH: 150, quality: 0.58 },
        { maxW: 120, maxH: 120, quality: 0.48 },
      ];

  for (const { maxW, maxH, quality } of jpegAttempts) {
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= MAX_DATA_URL_LENGTH) {
      return out;
    }
  }

  throw new Error('Gambar terlalu kompleks untuk dikompresi. Gunakan file PNG/JPG yang lebih sederhana.');
}

