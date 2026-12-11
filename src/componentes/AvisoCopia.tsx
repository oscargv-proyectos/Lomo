import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { estadoAvisoCopia, posponerAviso } from '../servicios/copias'
import css from './AvisoCopia.module.css'

/** Franja discreta que recuerda hacer copia, solo cuando hay cambios sin copiar. */
export default function AvisoCopia() {
  const [motivo, setMotivo] = useState('')

  useEffect(() => {
    let vivo = true
    estadoAvisoCopia().then((e) => vivo && setMotivo(e.mostrar ? e.motivo : ''))
    return () => {
      vivo = false
    }
  }, [])

  if (!motivo) return null
  return (
    <div className={css.aviso} role="status">
      <p>
        <strong>Haz una copia de seguridad.</strong> {motivo}
      </p>
      <div>
        <button
          className="boton"
          onClick={() => {
            posponerAviso(7)
            setMotivo('')
          }}
        >
          Más tarde
        </button>
        <Link to="/copias" className="boton boton-principal">
          Hacer copia
        </Link>
      </div>
    </div>
  )
}
