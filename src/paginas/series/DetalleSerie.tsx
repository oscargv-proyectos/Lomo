import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useParams } from 'react-router'
import { Cabecera, Portada } from '../../componentes/componentes'
import { actualizarSerie, db } from '../../db/db'
import { enRangos, resumirSerie } from '../../db/series'
import type { Ejemplar } from '../../db/tipos'
import css from './Series.module.css'

/** Por encima de esto la rejilla sería enorme: se listan rangos en su lugar. */
const MAXIMO_REJILLA = 300

export default function DetalleSerie() {
  const { id } = useParams()
  const navegar = useNavigate()
  const [editando, setEditando] = useState(false)

  const datos = useLiveQuery(async () => {
    const serie = await db.series.get(id!)
    if (!serie) return null
    const ejemplares = await db.ejemplares.where('serieId').equals(serie.id).toArray()
    return { serie, ejemplares }
  }, [id])

  if (datos === undefined) return null
  if (datos === null) return <Cabecera titulo="Serie no encontrada" volver />
  const { serie, ejemplares } = datos
  const resumen = resumirSerie(serie, ejemplares)

  // Por número, el primer ejemplar (puede haber repetidos)
  const porNumero = new Map<number, Ejemplar[]>()
  for (const e of ejemplares) if (e.numero !== null) porNumero.set(e.numero, [...(porNumero.get(e.numero) ?? []), e])
  const repetidos = [...porNumero.entries()].filter(([, l]) => l.length > 1).map(([n]) => n)
  const ordenados = [...ejemplares].sort((a, b) => (a.numero ?? Infinity) - (b.numero ?? Infinity))

  /** Abre el formulario manual con la serie y el número ya puestos. */
  const anadir = (numero: number | null) =>
    navegar('/anadir', {
      state: {
        manual: {
          tipo: serie.tipo,
          serieNombre: serie.nombre,
          numero,
          // Lo común de la serie se copia del último ejemplar
          ...comunes(ordenados.at(-1)),
        },
      },
    })

  return (
    <>
      <Cabecera titulo={serie.nombre} volver>
        <button className="boton" onClick={() => setEditando(!editando)}>
          {editando ? 'Cerrar' : 'Editar'}
        </button>
      </Cabecera>

      <div className={css.contenido}>
        {editando && <EditarSerie key={serie.id} id={serie.id} nombre={serie.nombre} total={serie.totalNumeros} cerrada={serie.cerrada} onHecho={() => setEditando(false)} />}

        <section className={css.resumen}>
          <div>
            <strong>{resumen.tengo.length}</strong>
            <span>{resumen.hasta ? `de ${resumen.hasta}` : 'números'}</span>
          </div>
          <div>
            <strong>{ejemplares.filter((e) => e.estado === 'leido').length}</strong>
            <span>leídos</span>
          </div>
          <div>
            <strong>{resumen.faltan.length}</strong>
            <span>faltan</span>
          </div>
        </section>

        <p className={css.estadoSerie}>
          {serie.totalNumeros
            ? `${serie.cerrada ? 'Serie terminada' : 'Serie abierta'} de ${serie.totalNumeros} números.`
            : 'Sin total indicado: solo se ven los huecos hasta tu número más alto. Pulsa «Editar» para ponerlo.'}
          {repetidos.length > 0 && ` Repetidos: ${enRangos(repetidos)}.`}
        </p>

        {resumen.faltan.length > 0 && (
          <div className={css.faltanCaja}>
            <span>
              Te faltan: <strong>{enRangos(resumen.faltan)}</strong>
            </span>
            <button className="boton boton-principal" onClick={() => anadir(resumen.faltan[0])}>
              Añadir el nº {resumen.faltan[0]}
            </button>
          </div>
        )}

        {resumen.hasta > 0 && resumen.hasta <= MAXIMO_REJILLA && (
          <section>
            <h2 className={css.subtitulo}>Números</h2>
            <ul className={css.rejilla}>
              {Array.from({ length: resumen.hasta }, (_, i) => i + 1).map((n) => {
                const ej = porNumero.get(n)?.[0]
                return (
                  <li key={n}>
                    {ej ? (
                      <Link to={`/ejemplar/${ej.id}`} className={css.tengo} data-estado={ej.estado} aria-label={`Nº ${n}: ${ej.titulo}`}>
                        {n}
                      </Link>
                    ) : (
                      <button className={css.falta} onClick={() => anadir(n)} aria-label={`Añadir el nº ${n}`}>
                        {n}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className={css.leyenda}>
              <span className={css.muestraLeido} /> leído <span className={css.muestraTengo} /> lo tienes <span className={css.muestraFalta} /> falta (tócalo para añadirlo)
            </p>
          </section>
        )}

        <section>
          <h2 className={css.subtitulo}>Ejemplares</h2>
          <ul className={css.portadas}>
            {ordenados.map((e) => (
              <li key={e.id}>
                <Link to={`/ejemplar/${e.id}`}>
                  <Portada ejemplarId={e.id} tiene={!!e.tienePortada} titulo={e.titulo} tipo={e.tipo} remota={e.portadaUrl} />
                  <span>{e.numero !== null ? `Nº ${e.numero.toLocaleString('es-ES')}` : 'Especial'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <button className="boton" onClick={() => anadir(null)}>
          Añadir otro ejemplar a esta serie
        </button>
      </div>
    </>
  )
}

function comunes(e?: Ejemplar) {
  if (!e) return {}
  return { editorial: e.editorial, formato: e.formato, autores: e.autores, idioma: e.idioma, ubicacion: e.ubicacion }
}

function EditarSerie({ id, nombre, total, cerrada, onHecho }: { id: string; nombre: string; total: number | null; cerrada: 0 | 1; onHecho: () => void }) {
  const [n, setN] = useState(nombre)
  const [t, setT] = useState(total?.toString() ?? '')
  const [c, setC] = useState(!!cerrada)
  const [error, setError] = useState('')

  async function guardar() {
    setError('')
    const totalNum = t.trim() ? Math.round(Number(t)) : null
    if (totalNum !== null && (!Number.isFinite(totalNum) || totalNum < 1)) {
      setError('El total tiene que ser un número mayor que 0')
      return
    }
    try {
      await actualizarSerie(id, { nombre: n, totalNumeros: totalNum, cerrada: c ? 1 : 0 })
      onHecho()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className={css.editar}>
      <label>
        Nombre
        <input value={n} onChange={(e) => setN(e.target.value)} />
      </label>
      <label>
        Total de números (si lo sabes)
        <input inputMode="numeric" value={t} onChange={(e) => setT(e.target.value)} placeholder="Ej.: 3 para una trilogía" />
      </label>
      <label className={css.casilla}>
        <input type="checkbox" checked={c} onChange={(e) => setC(e.target.checked)} />
        Serie terminada (no saldrán más)
      </label>
      {error && <p className={css.error}>{error}</p>}
      <button className="boton boton-principal" onClick={guardar}>
        Guardar
      </button>
    </section>
  )
}
