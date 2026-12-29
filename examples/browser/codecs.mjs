// Optional bridge for browser hosts. Pass the resulting PNG bytes to gazo.decode.
// Flatten transparency on the supplied background before handing off RGB.
export async function toPng(blob, background = '#fff') {
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0)
    const png = await canvas.convertToBlob({ type: 'image/png' })
    return Array.from(new Uint8Array(await png.arrayBuffer()))
  } finally {
    bitmap.close()
  }
}

// Accept the output of gazo.png. Check the actual format to catch PNG fallback.
export async function toWebP(bytes, quality = 0.9) {
  if (!(quality >= 0 && quality <= 1)) throw new RangeError('Invalid quality')
  const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], {type: 'image/png'}))
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    const blob = await canvas.convertToBlob({type: 'image/webp', quality})
    if (blob.type !== 'image/webp') throw new Error('WebP encoding is unavailable')
    return blob
  } finally {
    bitmap.close()
  }
}
