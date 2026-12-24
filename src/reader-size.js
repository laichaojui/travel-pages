export function readerSize(width, height, mode = 'fit') {
  const ratio = mode === 'large' ? 0.78 : 0.71;
  const horizontalMargin = mode === 'fit' ? 100 : mode === 'large' ? 28 : 90;
  const verticalMargin = mode === 'standard' ? 60 : 20;
  const limit = mode === 'standard' ? 610 : mode === 'large' ? 900 : Infinity;
  const pageWidth = Math.max(1, Math.floor(Math.min(limit,
    Math.max(1, width - horizontalMargin) / 2, Math.max(1, height - verticalMargin) * ratio)));
  return { width: pageWidth, height: Math.max(1, Math.floor(pageWidth / ratio)) };
}

export function mobileReaderSize(width, height) {
  const availableWidth = Math.max(1, width - 24);
  // Landscape phones scroll the sheet vertically to keep the writing readable.
  const pageWidth = Math.max(1, Math.floor(height < 360 ? Math.min(520, availableWidth) :
    Math.min(520, availableWidth, Math.max(1, height - 16) * 0.71)));
  return { width: pageWidth, height: Math.max(1, Math.floor(pageWidth / 0.71)) };
}
