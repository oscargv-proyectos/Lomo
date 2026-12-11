import { useLiveQuery } from 'dexie-react-hooks'
import { Cabecera } from '../../componentes/componentes'
import { db } from '../../db/db'
import { resumirSerie } from '../../db/series'
import { ESTADOS, TIPOS, type Ejemplar } from '../../db/tipos'
import css from './Estadisticas.module.css'

const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

/** Barras horizontales en HTML: etiqueta, barra proporcional y valor. */
function Barras({ filas, max }: { filas: { etiqueta: string; valor: number; color?: string }[]; max?: number }) {
  const tope = max ?? Math.max(1, ...filas.map((f) => f.valor))
  return (
    <ul className={css.barras}>
      {filas.map((f) => (
        <li key={f.etiqueta}>
          <span className={css.etiqueta}>{f.etiqueta}</span>
          <span className={css.pista}>
            <span style={{ width: `${(f.valor / tope) * 100}%`, background: f.color }} />
          </span>
          <span className={css.valor}>{f.valor.toLocaleString('es-ES')}</span>
        </li>
      ))}
    </ul>
  )
}

const COLOR_TIPO: Record<string, string> = {
  libro: 'var(--c-libro)',
  manga: 'var(--c-manga)',
  comic: 'var(--c-comic)',
  'novela-grafica': 'var(--c-ng)',
}

export default function Estadisticas() {
  const datos = useLiveQuery(async () => {
    const [ejemplares, series, prestados] = await Promise.all([db.ejemplares.toArray(), db.series.toArray(), db.prestamos.where('activo').equals(1).count()])
    const porSerie = new Map<string, Ejemplar[]>()
    for (const e of ejemplares) if (e.serieId) porSerie.set(e.serieId, [...(porSerie.get(e.serieId) ?? []), e])
    const resumenes = series.filter((s) => porSerie.has(s.id)).map((s) => resumirSerie(s, porSerie.get(s.id)!))
    return { ejemplares, prestados, seriesTotal: resumenes.length, seriesConHuecos: resumenes.filter((r) => r.faltan.length > 0).length }
  })
  if (!datos) return null
  const { ejemplares } = datos

  if (ejemplares.length === 0) {
    return (
      <>
        <Cabecera titulo="Estadísticas" volver />
        <p className={css.vacio}>Añade algunos ejemplares para ver aquí tus números.</p>
      </>
    )
  }

  const total = ejemplares.length
  const porTipo = TIPOS.map((t) => ({ etiqueta: t.etiqueta, valor: ejemplares.filter((e) => e.tipo === t.valor).length, color: COLOR_TIPO[t.valor] }))
  const porEstado = ESTADOS.map((s) => ({ etiqueta: s.etiqueta, valor: ejemplares.filter((e) => e.estado === s.valor).length }))
  const leidos = porEstado.find((e) => e.etiqueta === 'Leído')!.valor

  // Valor: suma de los precios puestos; el resto se estima con la media
  const conPrecio = ejemplares.filter((e) => e.precio !== null && e.precio > 0)
  const suma = conPrecio.reduce((s, e) => s + (e.precio ?? 0), 0)
  const media = conPrecio.length ? suma / conPrecio.length : 0
  const estimado = suma + media * (total - conPrecio.length)

  // Lecturas por año (según la fecha de lectura)
  const anios = new Map<string, number>()
  for (const e of ejemplares) if (e.estado === 'leido' && e.fechaLectura) anios.set(e.fechaLectura.slice(0, 4), (anios.get(e.fechaLectura.slice(0, 4)) ?? 0) + 1)
  const porAnio = [...anios.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([etiqueta, valor]) => ({ etiqueta, valor, color: 'var(--naranja)' }))
  const sinFecha = ejemplares.filter((e) => e.estado === 'leido' && !e.fechaLectura).length

  // Autores con más ejemplares (cada persona una vez por ejemplar)
  const autores = new Map<string, number>()
  for (const e of ejemplares) for (const n of new Set(e.autores.map((a) => a.nombre))) autores.set(n, (autores.get(n) ?? 0) + 1)
  const topAutores = [...autores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([etiqueta, valor]) => ({ etiqueta, valor, color: 'var(--azul)' }))

  const valorados = ejemplares.filter((e) => e.valoracion)
  const mediaValoracion = valorados.length ? valorados.reduce((s, e) => s + (e.valoracion ?? 0), 0) / valorados.length : null

  return (
    <>
      <Cabecera titulo="Estadísticas" volver />
      <div className={css.contenido}>
        <section className={css.cifras}>
          <div>
            <strong>{total.toLocaleString('es-ES')}</strong>
            <span>ejemplares</span>
          </div>
          <div>
            <strong>{Math.round((leidos / total) * 100)} %</strong>
            <span>leídos</span>
          </div>
          <div>
            <strong>{conPrecio.length ? euros(estimado) : '—'}</strong>
            <span>valor estimado</span>
          </div>
        </section>
        <p className={css.nota}>
          {conPrecio.length
            ? `Valor: ${euros(suma)} en los ${conPrecio.length} ejemplares con precio${conPrecio.length < total ? `; el resto se estima con la media (${euros(media)})` : ''}.`
            : 'Pon el precio en algunos ejemplares para estimar el valor de la colección.'}
        </p>

        <section>
          <h2>Por tipo</h2>
          <Barras filas={porTipo} />
        </section>

        <section>
          <h2>Lectura</h2>
          <Barras filas={porEstado.map((e) => ({ ...e, color: e.etiqueta === 'Leído' ? 'var(--naranja)' : e.etiqueta === 'Leyendo' ? 'var(--azul)' : 'var(--texto-suave)' }))} />
          {mediaValoracion !== null && <p className={css.nota}>Valoración media: {mediaValoracion.toLocaleString('es-ES', { maximumFractionDigits: 1 })} ★ en {valorados.length} ejemplares.</p>}
        </section>

        <section>
          <h2>Lecturas por año</h2>
          {porAnio.length ? <Barras filas={porAnio} /> : <p className={css.nota}>Aún no hay lecturas con fecha.</p>}
          {sinFecha > 0 && <p className={css.nota}>{sinFecha} leídos sin fecha de lectura no cuentan aquí.</p>}
        </section>

        {topAutores.length > 0 && (
          <section>
            <h2>Autores con más ejemplares</h2>
            <Barras filas={topAutores} />
          </section>
        )}

        <section className={css.cifras}>
          <div>
            <strong>{datos.seriesTotal}</strong>
            <span>series</span>
          </div>
          <div>
            <strong>{datos.seriesConHuecos}</strong>
            <span>con huecos</span>
          </div>
          <div>
            <strong>{datos.prestados}</strong>
            <span>prestados</span>
          </div>
        </section>
      </div>
    </>
  )
}
