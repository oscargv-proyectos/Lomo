const ANCHO_MAXIMO = 300
const CALIDAD = 0.8

/** Reduce una imagen a 300 px de ancho en JPEG (~20–30 KB) para guardarla en IndexedDB. */
export async function reducirImagen(original: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(original)
  const escala = Math.min(1, ANCHO_MAXIMO / bitmap.width)
  const ancho = Math.round(bitmap.width * escala)
  const alto = Math.round(bitmap.height * escala)

  const canvas = document.createElement('canvas')
  canvas.width = ancho
  canvas.height = alto
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, ancho, alto)
  bitmap.close()

  return new Promise((resolver, rechazar) =>
    canvas.toBlob((b) => (b ? resolver(b) : rechazar(new Error('No se pudo procesar la imagen'))), 'image/jpeg', CALIDAD),
  )
}

export function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader()
    lector.onload = () => resolver(lector.result as string)
    lector.onerror = () => rechazar(lector.error)
    lector.readAsDataURL(blob)
  })
}
