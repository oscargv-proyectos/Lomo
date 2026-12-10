import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Cabecera } from '../../componentes/componentes'
import { LogoLomo } from '../../componentes/marca'
import { db, leerAjuste, pedirPersistencia } from '../../db/db'
import { copiarJson, exportarJson } from '../../servicios/copias'
import css from './Mas.module.css'

export default function Mas() {
  const [persistente, setPersistente] = useState<boolean | null>(null)
  const [uso, setUso] = useState<string>('')
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState('')
  const ultimaCopia = useLiveQuery(() => leerAjuste<string>('ultimaCopia'))
  const total = useLiveQuery(() => db.ejemplares.count())

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersistente)
    navigator.storage?.estimate?.().then((e) => e.usage !== undefined && setUso(`${(e.usage / 1024 / 1024).toFixed(1)} MB`))
  }, [ultimaCopia])

  async function exportar(conPortadas: boolean) {
    setExportando(true)
    setError('')
    try {
      await exportarJson(conPortadas)
    } catch (e) {
      setError('No se pudo exportar: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setExportando(false)
    }
  }

  const enClaude = import.meta.env.MODE === 'artefacto'
  const [copiado, setCopiado] = useState(false)

  async function copiar() {
    setError('')
    try {
      await copiarJson()
      setCopiado(true)
    } catch {
      setError('El navegador no ha dejado copiar al portapapeles.')
    }
  }

  const esIos = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const instalada = window.matchMedia('(display-mode: standalone)').matches

  return (
    <>
      <Cabecera titulo="Más" />
      <div className={css.contenido}>
        <div className={css.marca}>
          <LogoLomo tamano={56} />
          <div>
            <strong>LOMO</strong>
            <span>Tu colección, en orden.</span>
          </div>
        </div>
        <section className={css.tarjeta}>
          <h2>Copia de seguridad</h2>
          <p>
            Tus datos solo viven en este navegador. Descarga una copia de vez en cuando y guárdala fuera del móvil.
          </p>
          <p className={css.suave}>
            {ultimaCopia ? `Última copia: ${new Date(ultimaCopia).toLocaleDateString('es-ES')}` : 'Aún no has hecho ninguna copia.'}
            {total !== undefined && ` · ${total} ejemplares`}
          </p>
          {enClaude ? (
            <>
              <p className={css.aviso}>
                Estás en la versión de prueba dentro de Claude: aquí no se pueden descargar archivos. Puedes copiar la colección
                (sin portadas) y pegarla donde quieras.
              </p>
              <button className="boton boton-principal" onClick={copiar}>
                {copiado ? '✓ Copiado' : 'Copiar JSON al portapapeles'}
              </button>
            </>
          ) : (
            <>
              <button className="boton boton-principal" disabled={exportando} onClick={() => exportar(true)}>
                Exportar JSON con portadas
              </button>
              <button className="boton" disabled={exportando} onClick={() => exportar(false)}>
                Exportar JSON sin portadas (más ligero)
              </button>
            </>
          )}
          {error && <p className={css.error}>{error}</p>}
          <p className={css.suave}>Importar y exportar a CSV llegan en la fase 4.</p>
        </section>

        <section className={css.tarjeta}>
          <h2>Almacenamiento</h2>
          <p>
            {persistente === null
              ? 'Comprobando…'
              : persistente
                ? '✓ El navegador ha marcado los datos como persistentes.'
                : '⚠ El navegador aún no garantiza que conserve los datos.'}
            {uso && ` Espacio usado: ${uso}.`}
          </p>
          {persistente === false && (
            <button className="boton" onClick={async () => setPersistente(await pedirPersistencia())}>
              Pedir almacenamiento persistente
            </button>
          )}
          {esIos && !instalada && (
            <p className={css.aviso}>
              En iPhone, Safari puede borrar los datos de webs que no visitas en 7 días. Instálala: botón Compartir → «Añadir a pantalla de inicio».
            </p>
          )}
        </section>

        <section className={css.tarjeta}>
          <h2>Próximamente</h2>
          <p className={css.suave}>Estadísticas (fase 4).</p>
        </section>
      </div>
    </>
  )
}
