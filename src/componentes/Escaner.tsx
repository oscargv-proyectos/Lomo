import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { IScannerControls } from '@zxing/browser'
import { Icono } from './marca'
import css from './Escaner.module.css'

/**
 * Escáner de códigos de barras con la cámara trasera.
 * Usa ZXing (funciona en iOS Safari, a diferencia de BarcodeDetector).
 * Se carga bajo demanda para no engordar el arranque de la app.
 */
export default function Escaner({ onCodigo, onCerrar }: { onCodigo: (codigo: string) => void; onCerrar: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlesRef = useRef<IScannerControls | null>(null)
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)
  const [hayLinterna, setHayLinterna] = useState(false)
  const [linterna, setLinterna] = useState(false)
  const [manual, setManual] = useState('')
  // Para no depender de una función nueva en cada render
  const onCodigoRef = useRef(onCodigo)
  onCodigoRef.current = onCodigo

  useEffect(() => {
    let cancelado = false

    async function arrancar() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin-camara')
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import('@zxing/browser'),
        import('@zxing/library'),
      ])
      const formatos = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]
      const lector = new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS, formatos]]), {
        delayBetweenScanAttempts: 120,
      })
      const controles = await lector.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        videoRef.current!,
        (resultado, _err, ctl) => {
          if (!resultado) return
          ctl.stop()
          navigator.vibrate?.(80)
          onCodigoRef.current(resultado.getText())
        },
      )
      if (cancelado) {
        controles.stop()
        return
      }
      controlesRef.current = controles
      setHayLinterna(!!controles.switchTorch)
      setListo(true)
    }

    arrancar().catch((e: unknown) => {
      if (cancelado) return
      const nombre = e instanceof Error ? e.name : ''
      setError(
        nombre === 'NotAllowedError'
          ? 'No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para esta web.'
          : nombre === 'NotFoundError' || (e instanceof Error && e.message === 'sin-camara')
            ? 'No se encuentra ninguna cámara disponible.'
            : 'No se pudo abrir la cámara. Si estás en la vista de prueba dentro de Claude, la cámara no está permitida: usa la versión instalada.',
      )
    })

    return () => {
      cancelado = true
      controlesRef.current?.stop()
    }
  }, [])

  async function alternarLinterna() {
    const c = controlesRef.current
    if (!c?.switchTorch) return
    await c.switchTorch(!linterna)
    setLinterna(!linterna)
  }

  function enviarManual(e: FormEvent) {
    e.preventDefault()
    if (manual.trim()) onCodigo(manual.trim())
  }

  return (
    <div className={css.capa} role="dialog" aria-label="Escanear código de barras">
      <video ref={videoRef} className={css.video} muted playsInline />

      <div className={css.superior}>
        <button className={css.botonRedondo} onClick={onCerrar} aria-label="Cerrar">
          <Icono nombre="cerrar" />
        </button>
        {hayLinterna && (
          <button className={css.botonRedondo} onClick={alternarLinterna} aria-pressed={linterna}>
            {linterna ? 'Luz ✓' : 'Luz'}
          </button>
        )}
      </div>

      {!error && (
        <div className={css.guia}>
          <span />
          <p>{listo ? 'Apunta al código de barras de la contraportada' : 'Abriendo la cámara…'}</p>
        </div>
      )}

      {error && <p className={css.error}>{error}</p>}

      <form className={css.manual} onSubmit={enviarManual}>
        <input inputMode="numeric" placeholder="…o escribe el código" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="boton boton-principal" disabled={!manual.trim()}>
          Buscar
        </button>
      </form>
    </div>
  )
}
