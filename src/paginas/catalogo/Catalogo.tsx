import { useDeferredValue, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { Cabecera, Portada } from '../../componentes/componentes'
import { Icono, MarcaLomo } from '../../componentes/marca'
import AvisoCopia from '../../componentes/AvisoCopia'
import { db } from '../../db/db'
import { normalizarTexto } from '../../db/normalizar'
import { ESTADOS, type Ejemplar, type EstadoLectura, type Serie, type TipoEjemplar } from '../../db/tipos'
import { useGuardado } from '../../hooks/hooks'
import css from './Catalogo.module.css'

type Orden = 'alta' | 'titulo' | 'autor' | 'serie' | 'anio' | 'valoracion'

const TIPOS_PESTANAS: { valor: TipoEjemplar; etiqueta: string }[] = [
  { valor: 'libro', etiqueta: 'Libros' },
  { valor: 'comic', etiqueta: 'Cómics' },
  { valor: 'manga', etiqueta: 'Manga' },
  { valor: 'novela-grafica', etiqueta: 'Novela gráfica' },
]

const ORDENES: { valor: Orden; etiqueta: string }[] = [
  { valor: 'alta', etiqueta: 'Añadidos recientemente' },
  { valor: 'titulo', etiqueta: 'Título' },
  { valor: 'autor', etiqueta: 'Autor' },
  { valor: 'serie', etiqueta: 'Serie y número' },
  { valor: 'anio', etiqueta: 'Año (más nuevo primero)' },
  { valor: 'valoracion', etiqueta: 'Valoración' },
]

interface Filtros {
  q: string
  tipo: TipoEjemplar | ''
  estado: EstadoLectura | ''
  serieId: string
  ubicacion: string
  prestado: '' | 'si' | 'no'
  orden: Orden
}

const FILTROS_INICIALES: Filtros = { q: '', tipo: '', estado: '', serieId: '', ubicacion: '', prestado: '', orden: 'alta' }

const comparar = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true })
const primerAutor = (e: Ejemplar) => e.autores[0]?.nombre ?? '￿'

function ordenar(lista: Ejemplar[], orden: Orden, series: Map<string, Serie>): Ejemplar[] {
  const copia = [...lista]
  switch (orden) {
    case 'alta':
      return copia.sort((a, b) => b.fechaAlta.localeCompare(a.fechaAlta))
    case 'titulo':
      return copia.sort((a, b) => comparar(a.titulo, b.titulo))
    case 'autor':
      return copia.sort((a, b) => comparar(primerAutor(a), primerAutor(b)) || comparar(a.titulo, b.titulo))
    case 'serie':
      return copia.sort((a, b) => {
        const sa = a.serieId ? (series.get(a.serieId)?.nombre ?? a.titulo) : a.titulo
        const sb = b.serieId ? (series.get(b.serieId)?.nombre ?? b.titulo) : b.titulo
        return comparar(sa, sb) || (a.numero ?? 0) - (b.numero ?? 0)
      })
    case 'anio':
      return copia.sort((a, b) => (b.anio ?? 0) - (a.anio ?? 0) || comparar(a.titulo, b.titulo))
    case 'valoracion':
      return copia.sort((a, b) => (b.valoracion ?? 0) - (a.valoracion ?? 0) || comparar(a.titulo, b.titulo))
  }
}

export default function Catalogo() {
  const [f, setF] = useGuardado<Filtros>('filtrosCatalogo', FILTROS_INICIALES)
  const [vista, setVista] = useGuardado<'cuadricula' | 'lista'>('vistaCatalogo', 'cuadricula', 'local')
  const [panelAbierto, setPanelAbierto] = useState(false)
  const [buscando, setBuscando] = useState(!!f.q)
  const q = useDeferredValue(f.q)

  const datos = useLiveQuery(async () => {
    const [ejemplares, series, prestamos] = await Promise.all([
      db.ejemplares.toArray(),
      db.series.toArray(),
      db.prestamos.where('activo').equals(1).toArray(),
    ])
    return { ejemplares, series: new Map(series.map((s) => [s.id, s])), prestados: new Set(prestamos.map((p) => p.ejemplarId)) }
  })

  // Texto normalizado de cada ejemplar para la búsqueda instantánea
  const indice = useMemo(() => {
    const m = new Map<string, string>()
    datos?.ejemplares.forEach((e) => {
      const serie = e.serieId ? datos.series.get(e.serieId)?.nombre : ''
      m.set(
        e.id,
        normalizarTexto([e.titulo, serie, e.autores.map((a) => a.nombre).join(' '), e.editorial, e.ubicacion, e.isbn, e.codigoBarras].join(' ')),
      )
    })
    return m
  }, [datos])

  const resultado = useMemo(() => {
    if (!datos) return []
    const palabras = normalizarTexto(q).split(' ').filter(Boolean)
    const filtrados = datos.ejemplares.filter(
      (e) =>
        (!f.tipo || e.tipo === f.tipo) &&
        (!f.estado || e.estado === f.estado) &&
        (!f.serieId || e.serieId === f.serieId) &&
        (!f.ubicacion || e.ubicacion === f.ubicacion) &&
        (!f.prestado || datos.prestados.has(e.id) === (f.prestado === 'si')) &&
        palabras.every((p) => indice.get(e.id)!.includes(p)),
    )
    return ordenar(filtrados, f.orden, datos.series)
  }, [datos, indice, q, f])

  if (!datos) return null

  const ubicaciones = [...new Set(datos.ejemplares.map((e) => e.ubicacion).filter(Boolean))].sort(comparar)
  const seriesOrdenadas = [...datos.series.values()].sort((a, b) => comparar(a.nombre, b.nombre))
  const filtrosActivos = [f.estado, f.serieId, f.ubicacion, f.prestado].filter(Boolean).length
  const cambiar = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setF((p) => ({ ...p, [k]: v }))

  if (datos.ejemplares.length === 0) {
    return (
      <>
        <Cabecera titulo={<MarcaLomo tamano={34} />} />
        <div className={css.vacio}>
          <p className={css.lema}>Tu colección, en orden.</p>
          <p>Todavía no hay nada en tu biblioteca.</p>
          <Link to="/anadir" className="boton boton-principal">
            Añadir el primero
          </Link>
        </div>
      </>
    )
  }

  return (
    <>
      <Cabecera titulo={<MarcaLomo tamano={34} />}>
        <button
          className="boton-icono"
          aria-label="Buscar"
          aria-pressed={buscando}
          onClick={() => {
            if (buscando) cambiar('q', '')
            setBuscando(!buscando)
          }}
        >
          <Icono nombre={buscando ? 'cerrar' : 'buscar'} />
        </button>
        <button className={`boton-icono ${css.conMarca}`} aria-label="Filtros y orden" aria-pressed={panelAbierto} onClick={() => setPanelAbierto(!panelAbierto)}>
          <Icono nombre="filtros" />
          {filtrosActivos > 0 && <span className={css.marca}>{filtrosActivos}</span>}
        </button>
        <button
          className="boton-icono"
          onClick={() => setVista(vista === 'cuadricula' ? 'lista' : 'cuadricula')}
          aria-label={vista === 'cuadricula' ? 'Ver en lista' : 'Ver en cuadrícula'}
        >
          <Icono nombre={vista === 'cuadricula' ? 'lista' : 'cuadricula'} />
        </button>
      </Cabecera>

      <nav className={css.pestanas} aria-label="Tipo">
        {[{ valor: '' as const, etiqueta: 'Todo' }, ...TIPOS_PESTANAS].map((t) => (
          <button key={t.valor} className={f.tipo === t.valor ? css.pestanaActiva : ''} onClick={() => cambiar('tipo', t.valor)}>
            {t.etiqueta}
          </button>
        ))}
      </nav>

      <AvisoCopia />

      {buscando && (
        <div className={css.barraBusqueda}>
          <Icono nombre="buscar" tamano={20} />
          <input type="search" autoFocus placeholder="Título, autor, serie, ISBN…" value={f.q} onChange={(e) => cambiar('q', e.target.value)} />
        </div>
      )}

      {panelAbierto && (
        <div className={css.panel}>
          <label>
            Estado
            <select value={f.estado} onChange={(e) => cambiar('estado', e.target.value as Filtros['estado'])}>
              <option value="">Todos</option>
              {ESTADOS.map((t) => (
                <option key={t.valor} value={t.valor}>{t.etiqueta}</option>
              ))}
            </select>
          </label>
          <label>
            Serie
            <select value={f.serieId} onChange={(e) => cambiar('serieId', e.target.value)}>
              <option value="">Todas</option>
              {seriesOrdenadas.map((s) => (
                <option key={s.id} value={s.id}>{s.nombre}</option>
              ))}
            </select>
          </label>
          <label>
            Ubicación
            <select value={f.ubicacion} onChange={(e) => cambiar('ubicacion', e.target.value)}>
              <option value="">Todas</option>
              {ubicaciones.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </label>
          <label>
            Préstamo
            <select value={f.prestado} onChange={(e) => cambiar('prestado', e.target.value as Filtros['prestado'])}>
              <option value="">Todos</option>
              <option value="si">Prestados</option>
              <option value="no">En casa</option>
            </select>
          </label>
          <label>
            Ordenar por
            <select value={f.orden} onChange={(e) => cambiar('orden', e.target.value as Orden)}>
              {ORDENES.map((o) => (
                <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
              ))}
            </select>
          </label>
          <button className="boton" onClick={() => setF({ ...FILTROS_INICIALES, q: f.q })} disabled={!filtrosActivos && f.orden === 'alta'}>
            Quitar filtros
          </button>
        </div>
      )}

      <p className={css.contador}>
        {resultado.length === datos.ejemplares.length
          ? `${resultado.length} ejemplares`
          : `${resultado.length} de ${datos.ejemplares.length} ejemplares`}
      </p>

      {resultado.length === 0 ? (
        <p className={css.vacio}>No hay nada que coincida.</p>
      ) : vista === 'cuadricula' ? (
        <ul className={css.cuadricula}>
          {resultado.map((e) => (
            <li key={e.id}>
              <Link to={`/ejemplar/${e.id}`} aria-label={e.titulo}>
                <Portada ejemplarId={e.id} tiene={!!e.tienePortada} titulo={e.titulo} tipo={e.tipo} remota={e.portadaUrl} />
                {datos.prestados.has(e.id) && <span className={css.marcaPrestado}>Prestado</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={css.lista}>
          {resultado.map((e) => {
            const serie = e.serieId ? datos.series.get(e.serieId) : undefined
            return (
              <li key={e.id}>
                <Link to={`/ejemplar/${e.id}`}>
                  <div className={css.miniPortada}>
                    <Portada ejemplarId={e.id} tiene={!!e.tienePortada} titulo="" tipo={e.tipo} mini remota={e.portadaUrl} />
                  </div>
                  <div className={css.textoFila}>
                    <strong>{e.titulo}</strong>
                    {serie && (
                      <span>
                        {serie.nombre}
                        {e.numero !== null && ` · nº ${e.numero.toLocaleString('es-ES')}`}
                      </span>
                    )}
                    <span>{e.autores.map((a) => a.nombre).filter((n, i, arr) => arr.indexOf(n) === i).join(', ')}</span>
                  </div>
                  <span className={css.estado} data-estado={e.estado}>
                    {datos.prestados.has(e.id) ? 'Prestado' : ESTADOS.find((s) => s.valor === e.estado)?.etiqueta}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
