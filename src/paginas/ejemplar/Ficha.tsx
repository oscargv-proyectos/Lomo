import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useParams } from 'react-router'
import { Cabecera, Estrellas, Selector } from '../../componentes/componentes'
import { borrarEjemplar, db } from '../../db/db'
import { formatearIsbn, hoy } from '../../db/normalizar'
import { ESTADOS, TIPOS, type Autor, type EstadoLectura } from '../../db/tipos'
import { usePortadaUrl } from '../../hooks/hooks'
import SeccionPrestamo from './SeccionPrestamo'
import css from './Ficha.module.css'

/** "Guion y dibujo: X" si coinciden; si no, cada rol por separado. */
export function textoAutores(autores: Autor[]): { rol: string; nombres: string }[] {
  const de = (rol: Autor['rol']) => autores.filter((a) => a.rol === rol).map((a) => a.nombre).join(', ')
  const autor = de('autor')
  const guion = de('guion')
  const dibujo = de('dibujo')
  const filas: { rol: string; nombres: string }[] = []
  if (autor) filas.push({ rol: 'Autor', nombres: autor })
  if (guion && guion === dibujo) filas.push({ rol: 'Guion y dibujo', nombres: guion })
  else {
    if (guion) filas.push({ rol: 'Guion', nombres: guion })
    if (dibujo) filas.push({ rol: 'Dibujo', nombres: dibujo })
  }
  return filas
}

const fechaLarga = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })

export default function Ficha() {
  const { id } = useParams()
  const navegar = useNavigate()
  const [confirmando, setConfirmando] = useState(false)
  const [sinopsisAbierta, setSinopsisAbierta] = useState(false)
  const datos = useLiveQuery(async () => {
    const e = await db.ejemplares.get(id!)
    if (!e) return null
    const serie = e.serieId ? await db.series.get(e.serieId) : undefined
    const prestamo = await db.prestamos.where('ejemplarId').equals(e.id).filter((p) => p.activo === 1).first()
    return { e, serie, prestamo }
  }, [id])
  const urlPortada = usePortadaUrl(id, !!datos?.e.tienePortada)

  if (datos === undefined) return null
  if (datos === null) return <Cabecera titulo="No encontrado" volver />
  const { e, serie, prestamo } = datos

  const cambiarEstado = (estado: EstadoLectura) =>
    db.ejemplares.update(e.id, {
      estado,
      fechaLectura: estado === 'leido' ? (e.fechaLectura ?? hoy()) : null,
      valoracion: estado === 'pendiente' ? null : e.valoracion,
    })

  async function borrar() {
    await borrarEjemplar(e.id)
    navegar('/', { replace: true })
  }

  const filas: [string, string | number | null | undefined][] = [
    ['Tipo', TIPOS.find((t) => t.valor === e.tipo)?.etiqueta],
    ...textoAutores(e.autores).map((f) => [f.rol, f.nombres] as [string, string]),
    ['Editorial', e.editorial],
    ['Formato', e.formato],
    ['ISBN', e.isbn && formatearIsbn(e.isbn)],
    ['Código de barras', e.codigoBarras],
    ['Año', e.anio],
    ['Idioma', e.idioma],
    ['Ubicación', e.ubicacion],
    ['Precio', e.precio !== null ? e.precio.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }) : null],
    ['Añadido', fechaLarga(e.fechaAlta)],
  ]

  return (
    <>
      <Cabecera titulo="" volver>
        <Link className="boton" to={`/ejemplar/${e.id}/editar`}>
          Editar
        </Link>
      </Cabecera>

      <article className={css.ficha}>
        <div className={css.top}>
          <div className={css.portada}>
            {urlPortada || e.portadaUrl ? <img src={urlPortada ?? e.portadaUrl} alt="Portada" referrerPolicy="no-referrer" /> : <span>Sin portada</span>}
          </div>
          <div>
            <h2 className={css.titulo}>{e.titulo}</h2>
            {serie && (
              <p className={css.serie}>
                <Link to={`/series/${serie.id}`} className={css.serieEnlace}>
                  {serie.nombre}
                </Link>
                {e.numero !== null && ` · nº ${e.numero.toLocaleString('es-ES')}`}
              </p>
            )}
            {prestamo && (
              <p className={css.prestado}>
                Prestado a {prestamo.persona} desde el {fechaLarga(prestamo.fechaPrestamo)}
              </p>
            )}
          </div>
        </div>

        <section className={css.lectura}>
          <Selector etiqueta="Estado de lectura" opciones={ESTADOS} valor={e.estado} onCambio={cambiarEstado} />
          {e.estado !== 'pendiente' && (
            <div className={css.valoracion}>
              <Estrellas valor={e.valoracion} onCambio={(v) => db.ejemplares.update(e.id, { valoracion: v })} />
              {e.estado === 'leido' && e.fechaLectura && <span>Leído el {fechaLarga(e.fechaLectura)}</span>}
            </div>
          )}
        </section>

        {e.sinopsis && (
          <section className={css.sinopsis}>
            <h3>Sinopsis</h3>
            <p className={sinopsisAbierta ? '' : css.recortada}>{e.sinopsis}</p>
            {e.sinopsis.length > 280 && (
              <button className={css.leerMas} onClick={() => setSinopsisAbierta(!sinopsisAbierta)}>
                {sinopsisAbierta ? 'Leer menos' : 'Leer más'}
              </button>
            )}
          </section>
        )}

        <dl className={css.datos}>
          {filas
            .filter(([, v]) => v !== null && v !== undefined && v !== '')
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>

        {e.notas && <p className={css.notas}>{e.notas}</p>}

        <SeccionPrestamo ejemplarId={e.id} />

        {confirmando ? (
          <div className={css.confirmar}>
            <p>¿Borrar «{e.titulo}»? No se puede deshacer.</p>
            <div>
              <button className="boton" onClick={() => setConfirmando(false)}>
                Cancelar
              </button>
              <button className="boton boton-peligro" onClick={borrar}>
                Sí, borrar
              </button>
            </div>
          </div>
        ) : (
          <button className="boton boton-peligro" onClick={() => setConfirmando(true)}>
            Borrar ejemplar
          </button>
        )}
      </article>
    </>
  )
}
