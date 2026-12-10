import { formatearIsbn } from '../db/normalizar'
import css from './BuscarEnInternet.module.css'

/**
 * Enlaces para buscar a mano en internet lo que las fuentes no tienen.
 * Se abren en el navegador; los datos se copian al formulario y la portada
 * se guarda en el móvil y se añade con «Galería».
 */
export default function BuscarEnInternet({ titulo = '', autor = '', editorial = '', isbn = '' }: { titulo?: string; autor?: string; editorial?: string; isbn?: string }) {
  const texto = [titulo, autor, editorial].map((s) => s.trim()).filter(Boolean).join(' ')
  const consulta = isbn ? (texto ? `${isbn} ${texto}` : isbn) : texto
  if (!consulta) return null

  const q = encodeURIComponent(consulta)
  const enlaces = [
    { texto: 'Google', url: `https://www.google.com/search?q=${encodeURIComponent(`${consulta} libro`)}` },
    { texto: 'Portada en imágenes', url: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${texto || consulta} portada`)}` },
    { texto: 'Amazon.es', url: `https://www.amazon.es/s?k=${q}&i=stripbooks` },
  ]

  return (
    <div className={css.caja}>
      <p>
        ¿No aparece? Búscalo en internet{isbn ? ` (ISBN ${formatearIsbn(isbn)})` : ''} y copia los datos. Para la portada, guarda la imagen y añádela con
        «Galería».
      </p>
      <div className={css.enlaces}>
        {enlaces.map((e) => (
          <a key={e.texto} className="boton" href={e.url} target="_blank" rel="noopener noreferrer">
            {e.texto} ↗
          </a>
        ))}
      </div>
    </div>
  )
}
