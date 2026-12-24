/**
 * Preprocesses a receipt photo for dramatically higher Tesseract OCR accuracy:
 * - Upscales small images so text is crisp (~1600px wide target)
 * - Converts to grayscale luminance
 * - Applies percentile contrast stretching (removes gray paper / shadows)
 * - Applies gentle sharpening via unsharp contrast around midtones
 */
export async function preprocessReceiptImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);

  const maxDim = 2200;
  const minWidth = 1400;
  let targetW = bitmap.width;
  let targetH = bitmap.height;

  if (targetW < minWidth) {
    const scale = Math.min(2.5, minWidth / Math.max(1, targetW));
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }
  if (Math.max(targetW, targetH) > maxDim) {
    const scale = maxDim / Math.max(targetW, targetH);
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    return file;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const data = imgData.data;
  const pixelCount = targetW * targetH;
  const gray = new Uint8Array(pixelCount);
  const hist = new Uint32Array(256);

  // Convert to luminance grayscale & build histogram
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = Math.round(
      0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    );
    gray[p] = lum;
    hist[lum]++;
  }

  // Find 2nd and 98th percentile bounds to stretch contrast
  let low = 0;
  let high = 255;
  let cumulative = 0;
  const lowTarget = pixelCount * 0.02;
  const highTarget = pixelCount * 0.98;

  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= lowTarget) {
      low = v;
      break;
    }
  }
  cumulative = 0;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= highTarget) {
      high = v;
      break;
    }
  }
  const range = Math.max(1, high - low);

  // Compute global Otsu threshold on stretched image for clean text/background separation
  const stretched = new Uint8Array(pixelCount);
  const sHist = new Uint32Array(256);
  for (let p = 0; p < pixelCount; p++) {
    const val = Math.min(255, Math.max(0, Math.round(((gray[p] - low) * 255) / range)));
    stretched[p] = val;
    sHist[val]++;
  }

  // Soft-contrast enhancement using stretched luminance (preserves thin strokes on crumpled paper)
  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    let v = stretched[p];
    if (v > 215) v = 255;
    else if (v < 70) v = Math.max(0, v - 15);
    else v = Math.round(((v - 70) / 145) * 235);

    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);

  return new Promise<Blob>((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob ?? file),
      "image/png",
      1
    );
  });
}
