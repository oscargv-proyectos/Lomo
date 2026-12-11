import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { Cabecera } from '../../componentes/componentes'
import { db } from '../../db/db'
import { normalizarTexto } from '../../db/normalizar'
import { enRangos, resumirSerie } from '../../db/series'
import { TIPOS, type Ejemplar } from '../../db/tipos'
import { useGuardado } from '../../hooks/hooks'
import css from './Series.module.css'

type Filtro = 'todas' | 'incompletas' | 'completas'

export default function ListaSeries() {
  const [f, setF] = useGuardado('filtrosSeries', { q: '', filtro: 'todas' as Filtro })

  const datos = useLiveQuery(async () => {
    const [series, ejemplares] = await Promise.all([db.series.toArray(), db.ejemplares.where('serieId').notEqual('').toArray()])
    const porSerie = new Map<string, Ejemplar[]>()
    for (const e of ejemplares) if (e.serieId) porSerie.set(e.serieId, [...(porSerie.get(e.serieId) ?? []), e])
    return series
      .map((s) => {
        const ej = porSerie.get(s.id) ?? []
        return { serie: s, total: ej.length, leidos: ej.filter((e) => e.estado === 'leido').length, resumen: resumirSerie(s, ej) }
      })
      .filter((x) => x.total > 0)
      .sort((a, b) => a.serie.nombre.localeCompare(b.serie.nombre, 'es', { numeric: true }))
  })

  const lista = useMemo(() => {
    const q = normalizarTexto(f.q)
    return (datos ?? []).filter(
      (x) =>
        (!q || x.serie.nombreNorm.includes(q)) &&
        (f.filtro === 'todas' || (f.filtro === 'incompletas' ? x.resumen.faltan.length > 0 : x.resumen.faltan.length === 0)),
    )
  }, [datos, f])

  if (!datos) return null

  return (
    <>
      <Cabecera titulo="Series" />
      {datos.length === 0 ? (
        <div className={css.vacio}>
          <p>Aún no tienes series.</p>
          <p>Al añadir un ejemplar, rellena «Serie» y «Número» y aparecerá aquí con los números que te faltan.</p>
        </div>
      ) : (
        <>
          <div className={css.barra}>
            <input type="search" placeholder="Buscar serie…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
            <select value={f.filtro} onChange={(e) => setF({ ...f, filtro: e.target.value as Filtro })} aria-label="Mostrar">
              <option value="todas">Todas</option>
              <option value="incompletas">Con huecos</option>
              <option value="completas">Sin huecos</option>
            </select>
          </div>
          <p className={css.contador}>{lista.length === datos.length ? `${datos.length} series` : `${lista.length} de ${datos.length} series`}</p>
          <ul className={css.lista}>
            {lista.map(({ serie, total, leidos, resumen }) => {
              const max = resumen.hasta || total
              const pct = max ? Math.round((resumen.tengo.length / max) * 100) : 100
              return (
                <li key={serie.id}>
                  <Link to={`/series/${serie.id}`}>
                    <div className={css.cabeceraSerie}>
                      <strong>{serie.nombre}</strong>
                      <span className={css.tipo}>{TIPOS.find((t) => t.valor === serie.tipo)?.etiqueta}</span>
                    </div>
                    <div className={css.progreso} aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <div className={css.detalle}>
                      <span>
                        {resumen.hasta ? `${resumen.tengo.length} de ${resumen.hasta}` : `${total} ejemplares`}
                        {serie.totalNumeros ? '' : resumen.hasta ? ' (total sin indicar)' : ''}
                        {` · ${leidos} leídos`}
                      </span>
                      {resumen.faltan.length > 0 ? (
                        <span className={css.faltan}>Faltan: {acortar(enRangos(resumen.faltan))}</span>
                      ) : resumen.completa ? (
                        <span className={css.completa}>Completa ✓</span>
                      ) : null}
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}

const acortar = (t: string) => (t.length > 40 ? t.slice(0, 38).replace(/,\s*[^,]*$/, '') + '…' : t)
