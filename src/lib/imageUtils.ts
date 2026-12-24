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
