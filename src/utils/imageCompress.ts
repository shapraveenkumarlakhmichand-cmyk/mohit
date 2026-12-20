export async function compressReceiptImage(
  file: File,
  maxDimension = 1200,
  quality = 0.72
): Promise<{ ok: true; dataUrl: string; name: string } | { ok: false; error: string }> {
  if (file.type === 'application/pdf') {
    if (file.size > 1.2 * 1024 * 1024) {
      return {
        ok: false,
        error: 'PDF attachment must be smaller than 1.2 MB for fast offline storage.',
      };
    }
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        if (!res) resolve({ ok: false, error: 'Failed to read PDF file.' });
        else resolve({ ok: true, dataUrl: res, name: file.name });
      };
      reader.onerror = () => resolve({ ok: false, error: 'Failed to read PDF file.' });
      reader.readAsDataURL(file);
    });
  }

  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Select an image (JPG, PNG, WEBP) or small PDF.' };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        resolve({ ok: false, error: 'Could not read image file.' });
        return;
      }
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ok: true, dataUrl: rawUrl, name: file.name });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        const safeName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        resolve({ ok: true, dataUrl: compressed, name: safeName });
      };
      img.onerror = () => resolve({ ok: false, error: 'Invalid or corrupted image file.' });
      img.src = rawUrl;
    };
    reader.onerror = () => resolve({ ok: false, error: 'Failed to read image file.' });
    reader.readAsDataURL(file);
  });
}
