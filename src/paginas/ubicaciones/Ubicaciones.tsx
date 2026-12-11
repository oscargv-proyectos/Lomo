import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router'
import { Autocompletar, Cabecera } from '../../componentes/componentes'
import { db, renombrarUbicacion } from '../../db/db'
import css from './Ubicaciones.module.css'

/** Filtros del catálogo con solo una ubicación (mismas claves que usa el catálogo). */
function verEnCatalogo(ubicacion: string) {
  sessionStorage.setItem('filtrosCatalogo', JSON.stringify({ q: '', tipo: '', estado: '', serieId: '', ubicacion, prestado: '', orden: 'titulo' }))
}

export default function Ubicaciones() {
  const navegar = useNavigate()
  const [editando, setEditando] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState('')
  const [aviso, setAviso] = useState('')

  const datos = useLiveQuery(async () => {
    const cuenta = new Map<string, { total: number; leidos: number }>()
    let sinUbicacion = 0
    await db.ejemplares.each((e) => {
      if (!e.ubicacion) {
        sinUbicacion++
        return
      }
      const c = cuenta.get(e.ubicacion) ?? { total: 0, leidos: 0 }
      c.total++
      if (e.estado === 'leido') c.leidos++
      cuenta.set(e.ubicacion, c)
    })
    return { lista: [...cuenta.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true })), sinUbicacion }
  })
  if (!datos) return null
  const nombres = datos.lista.map(([n]) => n)

  async function guardar(actual: string) {
    const destino = nuevo.trim()
    if (!destino || destino === actual) {
      setEditando(null)
      return
    }
    const fusion = nombres.includes(destino)
    const n = await renombrarUbicacion(actual, destino)
    setAviso(fusion ? `${n} ejemplares movidos a «${destino}» (se han juntado las dos).` : `«${actual}» ahora se llama «${destino}» (${n} ejemplares).`)
    setEditando(null)
  }

  return (
    <>
      <Cabecera titulo="Ubicaciones" volver />
      <div className={css.contenido}>
        <p className={css.ayuda}>
          Dónde guardas cada ejemplar: estanterías, cajas… Se asigna en la ficha de cada uno. Aquí puedes ver qué hay en cada sitio y cambiarle el nombre. Si le pones el
          nombre de otra ubicación, se juntan.
        </p>
        {aviso && <p className={css.aviso}>{aviso}</p>}

        {datos.lista.length === 0 ? (
          <p className={css.vacio}>Aún no has puesto ubicación a ningún ejemplar.</p>
        ) : (
          <ul className={css.lista}>
            {datos.lista.map(([nombre, c]) => (
              <li key={nombre}>
                {editando === nombre ? (
                  <div className={css.edicion}>
                    <Autocompletar id="nuevaUbicacion" valor={nuevo} onCambio={setNuevo} sugerencias={nombres.filter((n) => n !== nombre)} />
                    <div className={css.botones}>
                      <button className="boton" onClick={() => setEditando(null)}>
                        Cancelar
                      </button>
                      <button className="boton boton-principal" onClick={() => guardar(nombre)}>
                        Guardar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={css.fila}>
                    <button
                      className={css.nombre}
                      onClick={() => {
                        verEnCatalogo(nombre)
                        navegar('/')
                      }}
                    >
                      <strong>{nombre}</strong>
                      <span>
                        {c.total} {c.total === 1 ? 'ejemplar' : 'ejemplares'} · {c.leidos} leídos
                      </span>
                    </button>
                    <button
                      className="boton"
                      onClick={() => {
                        setEditando(nombre)
                        setNuevo(nombre)
                        setAviso('')
                      }}
                    >
                      Renombrar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {datos.sinUbicacion > 0 && <p className={css.ayuda}>{datos.sinUbicacion} ejemplares no tienen ubicación.</p>}
      </div>
    </>
  )
}
