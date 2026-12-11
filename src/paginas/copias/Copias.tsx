import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Cabecera, Selector } from '../../componentes/componentes'
import { db, leerAjuste } from '../../db/db'
import {
  cambiosDesdeCopia,
  copiarJson,
  exportar,
  importar,
  leerCopia,
  puedeCompartirArchivos,
  type Copia,
  type ModoImportar,
  type ResumenCopia,
} from '../../servicios/copias'
import css from './Copias.module.css'

const enClaude = import.meta.env.MODE === 'artefacto'

/** 1 serie / 3 series */
const n = (cantidad: number, singular: string, plural: string) => `${cantidad} ${cantidad === 1 ? singular : plural}`

const fechaLarga = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : 'fecha desconocida'

export default function Copias() {
  const ultimaCopia = useLiveQuery(() => leerAjuste<string>('ultimaCopia'))
  const datos = useLiveQuery(async () => ({ ejemplares: await db.ejemplares.count(), portadas: await db.portadas.count() }))
  const [conPortadas, setConPortadas] = useState(true)
  const [trabajando, setTrabajando] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [error, setError] = useState('')
  const [cambios, setCambios] = useState(cambiosDesdeCopia())

  // Importación
  const [leida, setLeida] = useState<{ copia: Copia; resumen: ResumenCopia } | null>(null)
  const [modo, setModo] = useState<ModoImportar>('anadir')
  const [confirmando, setConfirmando] = useState(false)

  const compartir = puedeCompartirArchivos()
  // Tamaño aproximado: ~25 KB por portada + ~1,5 KB por ejemplar
  const mb = datos ? ((conPortadas ? datos.portadas * 33_000 : 0) + datos.ejemplares * 1500) / 1024 / 1024 : 0

  async function hacerCopia(modoEnvio: 'compartir' | 'descargar') {
    setError('')
    setMensaje('')
    setTrabajando('Preparando la copia…')
    try {
      const r = await exportar(conPortadas, modoEnvio === 'compartir')
      if (r === 'compartido') setMensaje('Copia enviada. Guárdala fuera del móvil (Drive, correo…).')
      else if (r === 'descargado') setMensaje('Copia guardada en Descargas.')
      setCambios(cambiosDesdeCopia())
    } catch (e) {
      setError('No se pudo hacer la copia: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setTrabajando('')
    }
  }

  async function copiarAlPortapapeles() {
    setError('')
    try {
      await copiarJson()
      setMensaje('Copia (sin portadas) copiada al portapapeles.')
      setCambios(cambiosDesdeCopia())
    } catch {
      setError('El navegador no ha dejado copiar al portapapeles.')
    }
  }

  async function elegirArchivo(archivo: File | undefined) {
    if (!archivo) return
    setError('')
    setMensaje('')
    setLeida(null)
    setConfirmando(false)
    setTrabajando('Leyendo la copia…')
    try {
      const r = await leerCopia(archivo)
      setLeida(r)
      setModo(r.resumen.nuevos > 0 ? 'anadir' : 'reemplazar')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTrabajando('')
    }
  }

  async function confirmarImportacion() {
    if (!leida) return
    if (modo === 'reemplazar' && !confirmando) {
      setConfirmando(true)
      return
    }
    setTrabajando('Importando…')
    setError('')
    try {
      const r = await importar(leida.copia, modo)
      setMensaje(
        modo === 'reemplazar'
          ? `Colección restaurada: ${n(r.ejemplares, 'ejemplar', 'ejemplares')}, ${n(r.series, 'serie', 'series')}, ${n(r.prestamos, 'préstamo', 'préstamos')} y ${n(r.portadas, 'portada', 'portadas')}.`
          : r.ejemplares
            ? `Añadidos: ${n(r.ejemplares, 'ejemplar', 'ejemplares')}, ${n(r.series, 'serie nueva', 'series nuevas')}, ${n(r.prestamos, 'préstamo', 'préstamos')} y ${n(r.portadas, 'portada', 'portadas')}.`
            : 'No había nada nuevo: ya tenías todos los ejemplares de la copia.',
      )
      setLeida(null)
      setConfirmando(false)
      setCambios(cambiosDesdeCopia())
    } catch (e) {
      setError('No se pudo importar: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setTrabajando('')
    }
  }

  return (
    <>
      <Cabecera titulo="Copia de seguridad" volver />
      <div className={css.contenido}>
        <p className={css.ayuda}>
          Tus libros solo se guardan en este navegador. Si borras los datos de Chrome o cambias de móvil, se pierden. Haz una copia después de añadir muchos libros y guárdala
          fuera del móvil.
        </p>

        <p className={css.estado}>
          {ultimaCopia ? `Última copia: ${fechaLarga(ultimaCopia)}.` : 'Aún no has hecho ninguna copia.'}{' '}
          {cambios > 0 ? `${n(cambios, 'cambio', 'cambios')} desde entonces.` : ultimaCopia ? 'Sin cambios desde entonces.' : ''}
        </p>

        {mensaje && <p className={css.ok}>{mensaje}</p>}
        {error && <p className={css.error}>{error}</p>}
        {trabajando && <p className={css.estado}>{trabajando}</p>}

        <section className={css.tarjeta}>
          <h2>Exportar</h2>
          <Selector
            etiqueta="Tipo de copia"
            valor={conPortadas ? 'completa' : 'ligera'}
            onCambio={(v) => setConPortadas(v === 'completa')}
            opciones={[
              { valor: 'completa', etiqueta: 'Completa' },
              { valor: 'ligera', etiqueta: 'Sin portadas' },
            ]}
          />
          <p className={css.ayuda}>
            {conPortadas
              ? `Libros, series, préstamos y portadas. Unos ${mb < 1 ? '<1' : Math.ceil(mb)} MB.`
              : `Todo menos las portadas, unos ${mb < 1 ? '<1' : Math.ceil(mb)} MB. Al restaurarla, las portadas no vuelven.`}
          </p>

          {enClaude ? (
            <>
              <p className={css.aviso}>En la vista de prueba de Claude no se pueden descargar ni compartir archivos. Puedes copiar la colección sin portadas.</p>
              <button className="boton boton-principal" onClick={copiarAlPortapapeles}>
                Copiar al portapapeles
              </button>
            </>
          ) : (
            <>
              {compartir && (
                <button className="boton boton-principal" disabled={!!trabajando} onClick={() => hacerCopia('compartir')}>
                  Enviar a Drive, correo…
                </button>
              )}
              <button className={`boton ${compartir ? '' : 'boton-principal'}`} disabled={!!trabajando} onClick={() => hacerCopia('descargar')}>
                Guardar en el móvil
              </button>
            </>
          )}
        </section>

        <section className={css.tarjeta}>
          <h2>Importar</h2>
          <p className={css.ayuda}>Elige un archivo de copia de EntreLomos (.json o .txt). Antes de cambiar nada verás qué contiene.</p>
          <label className="boton">
            Elegir archivo de copia
            <input type="file" accept=".json,.txt,application/json,text/plain" hidden onChange={(e) => elegirArchivo(e.target.files?.[0])} onClick={(e) => (e.currentTarget.value = '')} />
          </label>

          {leida && (
            <div className={css.vistaPrevia}>
              <strong>Copia del {fechaLarga(leida.resumen.fecha)}</strong>
              <ul>
                <li>
                  {n(leida.resumen.ejemplares, 'ejemplar', 'ejemplares')} ({leida.resumen.nuevos} que no tienes)
                </li>
                <li>{n(leida.resumen.series, 'serie', 'series')}</li>
                <li>{n(leida.resumen.prestamos, 'préstamo', 'préstamos')}</li>
                <li>{leida.resumen.portadas ? n(leida.resumen.portadas, 'portada', 'portadas') : 'Sin portadas (copia ligera)'}</li>
              </ul>

              <div className={css.modos} role="radiogroup" aria-label="Cómo importar">
                <label className={modo === 'anadir' ? css.modoActivo : ''}>
                  <input type="radio" name="modo" checked={modo === 'anadir'} onChange={() => (setModo('anadir'), setConfirmando(false))} />
                  <span>
                    <strong>Añadir lo que falta</strong>
                    <small>Entran los {leida.resumen.nuevos} ejemplares que no tienes. No se toca nada de lo que ya hay.</small>
                  </span>
                </label>
                <label className={modo === 'reemplazar' ? css.modoActivo : ''}>
                  <input type="radio" name="modo" checked={modo === 'reemplazar'} onChange={() => setModo('reemplazar')} />
                  <span>
                    <strong>Reemplazar todo</strong>
                    <small>Tu colección queda exactamente como en la copia. Se borra lo que tienes ahora ({datos?.ejemplares ?? 0} ejemplares).</small>
                  </span>
                </label>
              </div>

              {confirmando && (
                <p className={css.error}>
                  ¿Seguro? Se borrarán tus {datos?.ejemplares ?? 0} ejemplares actuales y se pondrán los {leida.resumen.ejemplares} de la copia. No se puede deshacer.
                </p>
              )}

              <div className={css.dosBotones}>
                <button className="boton" onClick={() => (setLeida(null), setConfirmando(false))}>
                  Cancelar
                </button>
                <button
                  className={`boton ${modo === 'reemplazar' ? 'boton-peligro' : 'boton-principal'}`}
                  disabled={!!trabajando || (modo === 'anadir' && leida.resumen.nuevos === 0)}
                  onClick={confirmarImportacion}
                >
                  {modo === 'reemplazar' ? (confirmando ? 'Sí, reemplazar todo' : 'Reemplazar todo') : `Añadir ${leida.resumen.nuevos}`}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
