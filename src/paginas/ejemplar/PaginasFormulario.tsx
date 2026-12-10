import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router'
import { Cabecera } from '../../componentes/componentes'
import { db } from '../../db/db'
import type { DatosEjemplar } from '../../db/tipos'
import FormularioEjemplar from './FormularioEjemplar'

export function EditarEjemplar() {
  const { id } = useParams()
  const navegar = useNavigate()
  const inicial = useLiveQuery(async () => {
    const e = await db.ejemplares.get(id!)
    if (!e) return null
    const serie = e.serieId ? await db.series.get(e.serieId) : undefined
    const { id: _id, fechaAlta: _f, serieId: _s, tienePortada: _t, ...resto } = e
    return { ...resto, serieNombre: serie?.nombre ?? '' } satisfies DatosEjemplar
  }, [id])

  if (inicial === undefined) return null
  if (inicial === null) return <Cabecera titulo="No encontrado" volver />

  return (
    <>
      <Cabecera titulo="Editar" volver />
      {/* La clave evita que el formulario se reinicie si la consulta se vuelve a emitir */}
      <FormularioEjemplar key={id} inicial={inicial} id={id} onGuardado={() => navegar(-1)} />
    </>
  )
}
