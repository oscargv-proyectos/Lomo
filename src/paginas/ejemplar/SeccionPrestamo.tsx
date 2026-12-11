import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Autocompletar } from '../../componentes/componentes'
import { db, devolver, prestar } from '../../db/db'
import { hoy } from '../../db/normalizar'
import { diasDesde, textoDias } from '../../db/series'
import css from './Ficha.module.css'

export const fechaCorta = (f: string) => {
  const [a, m, d] = f.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Préstamo del ejemplar: prestar, devolver e historial. */
export default function SeccionPrestamo({ ejemplarId }: { ejemplarId: string }) {
  const [abierto, setAbierto] = useState(false)
  const [persona, setPersona] = useState('')
  const [fecha, setFecha] = useState(hoy())
  const [verHistorial, setVerHistorial] = useState(false)

  const prestamos = useLiveQuery(() => db.prestamos.where('ejemplarId').equals(ejemplarId).reverse().sortBy('fechaPrestamo'), [ejemplarId]) ?? []
  // Personas a las que ya has prestado algo, para autocompletar
  const personas =
    useLiveQuery(async () => {
      const nombres = new Set<string>()
      await db.prestamos.each((p) => nombres.add(p.persona))
      return [...nombres].sort((a, b) => a.localeCompare(b, 'es'))
    }) ?? []

  const activo = prestamos.find((p) => p.activo === 1)
  const historial = prestamos.filter((p) => p.activo === 0)

  async function confirmar() {
    if (!persona.trim()) return
    await prestar(ejemplarId, persona, fecha || hoy())
    setAbierto(false)
    setPersona('')
    setFecha(hoy())
  }

  return (
    <section className={css.prestamo}>
      <h3>Préstamo</h3>
      {activo ? (
        <div className={css.prestadoCaja}>
          <p>
            Prestado a <strong>{activo.persona}</strong> el {fechaCorta(activo.fechaPrestamo)} ({textoDias(diasDesde(activo.fechaPrestamo))})
          </p>
          <button className="boton boton-principal" onClick={() => devolver(activo.id, hoy())}>
            Ya me lo ha devuelto
          </button>
        </div>
      ) : abierto ? (
        <div className={css.formPrestamo}>
          <label htmlFor="persona">¿A quién se lo dejas?</label>
          <Autocompletar id="persona" valor={persona} onCambio={setPersona} sugerencias={personas} placeholder="Nombre" />
          <label htmlFor="fechaPrestamo">Fecha</label>
          <input id="fechaPrestamo" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          <div className={css.dosBotones}>
            <button className="boton" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
            <button className="boton boton-principal" onClick={confirmar} disabled={!persona.trim()}>
              Prestar
            </button>
          </div>
        </div>
      ) : (
        <button className="boton" onClick={() => setAbierto(true)}>
          Prestar este ejemplar
        </button>
      )}

      {historial.length > 0 && (
        <>
          <button className={css.leerMas} onClick={() => setVerHistorial(!verHistorial)}>
            {verHistorial ? 'Ocultar historial' : `Historial de préstamos (${historial.length})`}
          </button>
          {verHistorial && (
            <ul className={css.historial}>
              {historial.map((p) => (
                <li key={p.id}>
                  {p.persona}: {fechaCorta(p.fechaPrestamo)} → {p.fechaDevolucion ? fechaCorta(p.fechaDevolucion) : '—'}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
