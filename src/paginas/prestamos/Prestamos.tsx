import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { Cabecera, Portada, Selector } from '../../componentes/componentes'
import { db, devolver } from '../../db/db'
import { hoy } from '../../db/normalizar'
import { diasDesde, textoDias } from '../../db/series'
import type { Ejemplar, Prestamo } from '../../db/tipos'
import { fechaCorta } from '../ejemplar/SeccionPrestamo'
import css from './Prestamos.module.css'

type Vista = 'activos' | 'personas' | 'historial'

/** A partir de estos días se resalta el préstamo, por si toca reclamarlo. */
const DIAS_AVISO = 90

export default function Prestamos() {
  const [vista, setVista] = useState<Vista>('activos')

  const datos = useLiveQuery(async () => {
    const prestamos = await db.prestamos.toArray()
    const ids = [...new Set(prestamos.map((p) => p.ejemplarId))]
    const ejemplares = new Map<string, Ejemplar>()
    ;(await db.ejemplares.bulkGet(ids)).forEach((e) => e && ejemplares.set(e.id, e))
    return prestamos.filter((p) => ejemplares.has(p.ejemplarId)).map((p) => ({ p, e: ejemplares.get(p.ejemplarId)! }))
  })
  if (!datos) return null

  // Los más antiguos primero: son los que más urge reclamar
  const activos = datos.filter((x) => x.p.activo === 1).sort((a, b) => a.p.fechaPrestamo.localeCompare(b.p.fechaPrestamo))
  const historial = datos.filter((x) => x.p.activo === 0).sort((a, b) => (b.p.fechaDevolucion ?? '').localeCompare(a.p.fechaDevolucion ?? ''))
  const porPersona = new Map<string, { p: Prestamo; e: Ejemplar }[]>()
  for (const x of activos) porPersona.set(x.p.persona, [...(porPersona.get(x.p.persona) ?? []), x])

  const botonDevolver = (p: Prestamo) => (
    <button className="boton" onClick={() => devolver(p.id, hoy())}>
      Devuelto
    </button>
  )

  return (
    <>
      <Cabecera titulo="Préstamos" />
      <div className={css.contenido}>
        <Selector
          etiqueta="Vista"
          valor={vista}
          onCambio={setVista}
          opciones={[
            { valor: 'activos', etiqueta: `Prestados (${activos.length})` },
            { valor: 'personas', etiqueta: 'Por persona' },
            { valor: 'historial', etiqueta: 'Devueltos' },
          ]}
        />

        {vista === 'activos' &&
          (activos.length ? (
            <ul className={css.lista}>
              {activos.map(({ p, e }) => (
                <Fila key={p.id} ejemplar={e} detalle={`${p.persona} · ${textoDias(diasDesde(p.fechaPrestamo))}`} alerta={diasDesde(p.fechaPrestamo) > DIAS_AVISO}>
                  {botonDevolver(p)}
                </Fila>
              ))}
            </ul>
          ) : (
            <p className={css.vacio}>No tienes nada prestado. Para prestar un ejemplar, ábrelo y pulsa «Prestar este ejemplar».</p>
          ))}

        {vista === 'personas' &&
          (porPersona.size ? (
            [...porPersona.entries()]
              .sort((a, b) => a[0].localeCompare(b[0], 'es'))
              .map(([persona, lista]) => (
                <section key={persona}>
                  <h2 className={css.persona}>
                    {persona} <span>({lista.length})</span>
                  </h2>
                  <ul className={css.lista}>
                    {lista.map(({ p, e }) => (
                      <Fila key={p.id} ejemplar={e} detalle={`desde el ${fechaCorta(p.fechaPrestamo)}`} alerta={diasDesde(p.fechaPrestamo) > DIAS_AVISO}>
                        {botonDevolver(p)}
                      </Fila>
                    ))}
                  </ul>
                </section>
              ))
          ) : (
            <p className={css.vacio}>Nadie tiene libros tuyos ahora mismo.</p>
          ))}

        {vista === 'historial' &&
          (historial.length ? (
            <ul className={css.lista}>
              {historial.map(({ p, e }) => (
                <Fila
                  key={p.id}
                  ejemplar={e}
                  detalle={`${p.persona} · ${fechaCorta(p.fechaPrestamo)} → ${p.fechaDevolucion ? fechaCorta(p.fechaDevolucion) : '—'}`}
                />
              ))}
            </ul>
          ) : (
            <p className={css.vacio}>Aún no hay préstamos devueltos.</p>
          ))}
      </div>
    </>
  )
}

function Fila({ ejemplar: e, detalle, alerta, children }: { ejemplar: Ejemplar; detalle: string; alerta?: boolean; children?: ReactNode }) {
  return (
    <li className={css.fila}>
      <Link to={`/ejemplar/${e.id}`} className={css.enlace}>
        <div className={css.mini}>
          <Portada ejemplarId={e.id} tiene={!!e.tienePortada} titulo="" tipo={e.tipo} mini remota={e.portadaUrl} />
        </div>
        <div className={css.texto}>
          <strong>{e.titulo}</strong>
          <span className={alerta ? css.alerta : ''}>{detalle}</span>
        </div>
      </Link>
      {children}
    </li>
  )
}
