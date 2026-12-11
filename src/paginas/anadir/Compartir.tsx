import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Cabecera } from '../../componentes/componentes'
import { asinDeUrl, interpretarCompartido, isbnDeAsin, resolverEnlace } from '../../servicios/compartir'

/**
 * Destino de «Compartir» en Android: recibe lo que manda otra app (por ejemplo Amazon),
 * saca ISBN, título y autor, y abre «Añadir» con la búsqueda hecha.
 */
export default function Compartir() {
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const [estado, setEstado] = useState('Leyendo lo que has compartido…')

  useEffect(() => {
    let cancelado = false
    ;(async () => {
      const c = interpretarCompartido({
        title: params.get('title') ?? '',
        text: params.get('text') ?? '',
        url: params.get('url') ?? '',
      })
      // Enlace corto de Amazon: se resuelve para sacar el código del producto
      if (!c.isbn && c.enlaceCorto) {
        setEstado('Abriendo el enlace de Amazon…')
        try {
          c.isbn = isbnDeAsin(asinDeUrl(await resolverEnlace(c.enlaceCorto)))
        } catch {
          // Sin conexión o sin la función de Vercel: se sigue con el título
        }
      }
      if (cancelado) return
      if (!c.isbn && !c.titulo) {
        setEstado('No se ha reconocido ningún libro en lo compartido. Prueba a buscarlo a mano.')
        return
      }
      navegar('/anadir', { replace: true, state: { compartido: c } })
    })()
    return () => {
      cancelado = true
    }
  }, [params, navegar])

  return (
    <>
      <Cabecera titulo="Compartido" />
      <p style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--texto-suave)' }}>{estado}</p>
    </>
  )
}
