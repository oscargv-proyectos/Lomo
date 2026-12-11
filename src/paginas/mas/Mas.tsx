import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { Cabecera } from '../../componentes/componentes'
import { LogoLomo, NOMBRE_APP } from '../../componentes/marca'
import { db, leerAjuste, pedirPersistencia } from '../../db/db'
import css from './Mas.module.css'

export default function Mas() {
  const [persistente, setPersistente] = useState<boolean | null>(null)
  const [uso, setUso] = useState<string>('')
  const ultimaCopia = useLiveQuery(() => leerAjuste<string>('ultimaCopia'))
  const total = useLiveQuery(() => db.ejemplares.count())

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersistente)
    navigator.storage?.estimate?.().then((e) => e.usage !== undefined && setUso(`${(e.usage / 1024 / 1024).toFixed(1)} MB`))
  }, [ultimaCopia])

  const esIos = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const instalada = window.matchMedia('(display-mode: standalone)').matches

  return (
    <>
      <Cabecera titulo="Más" />
      <div className={css.contenido}>
        <div className={css.marca}>
          <LogoLomo tamano={56} />
          <div>
            <strong>{NOMBRE_APP}</strong>
            <span>Tu colección, en orden.</span>
          </div>
        </div>
        <Link to="/copias" className={`${css.tarjeta} ${css.enlaceTarjeta}`}>
          <h2>Copia de seguridad</h2>
          <p className={css.suave}>
            {ultimaCopia ? `Última copia: ${new Date(ultimaCopia).toLocaleDateString('es-ES')}` : 'Aún no has hecho ninguna copia'}
            {total !== undefined && ` · ${total} ejemplares`}
          </p>
        </Link>

        <Link to="/estadisticas" className={`${css.tarjeta} ${css.enlaceTarjeta}`}>
          <h2>Estadísticas</h2>
          <p className={css.suave}>Cuántos tienes por tipo, lo leído, valor de la colección y lecturas por año</p>
        </Link>

        <Link to="/ubicaciones" className={`${css.tarjeta} ${css.enlaceTarjeta}`}>
          <h2>Ubicaciones</h2>
          <p className={css.suave}>Qué hay en cada estantería o caja, y cambiarles el nombre</p>
        </Link>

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

      </div>
    </>
  )
}
