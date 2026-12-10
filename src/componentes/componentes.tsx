import { useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router'
import type { TipoEjemplar } from '../db/tipos'
import { normalizarTexto } from '../db/normalizar'
import { usePortadaUrl, useVisible } from '../hooks/hooks'
import { Icono, type NombreIcono } from './marca'
import css from './componentes.module.css'

export function BarraNavegacion() {
  const enlaces: { a: string; texto: string; icono: NombreIcono; principal?: boolean }[] = [
    { a: '/', texto: 'Biblioteca', icono: 'biblioteca' },
    { a: '/series', texto: 'Series', icono: 'series' },
    { a: '/anadir', texto: 'Añadir', icono: 'mas_add', principal: true },
    { a: '/prestamos', texto: 'Préstamos', icono: 'prestamos' },
    { a: '/mas', texto: 'Más', icono: 'mas' },
  ]
  return (
    <nav className={css.barra}>
      {enlaces.map((e) => (
        <NavLink
          key={e.a}
          to={e.a}
          end={e.a === '/'}
          className={({ isActive }) => [css.enlace, e.principal && css.principal, isActive && css.activo].filter(Boolean).join(' ')}
        >
          <span className={css.icono}>
            <Icono nombre={e.icono} tamano={e.principal ? 28 : 24} />
          </span>
          <span>{e.texto}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export function Cabecera({ titulo, volver, children }: { titulo: ReactNode; volver?: boolean; children?: ReactNode }) {
  const navegar = useNavigate()
  return (
    <header className={css.cabecera}>
      {volver && (
        <button className={css.volver} onClick={() => navegar(-1)} aria-label="Volver">
          <Icono nombre="volver" tamano={26} />
        </button>
      )}
      <h1>{titulo}</h1>
      <div className={css.accionesCabecera}>{children}</div>
    </header>
  )
}

const ETIQUETA_TIPO: Record<TipoEjemplar, string> = { libro: 'Libro', manga: 'Manga', comic: 'Cómic', 'novela-grafica': 'N. gráfica' }

/** Portada que solo se carga de IndexedDB cuando está cerca de verse. */
export function Portada({
  ejemplarId,
  tiene,
  titulo,
  tipo,
  mini,
  remota,
}: {
  ejemplarId: string
  tiene: boolean
  titulo: string
  tipo: TipoEjemplar
  mini?: boolean
  remota?: string
}) {
  const [ref, visible] = useVisible<HTMLDivElement>()
  const [falloRemota, setFalloRemota] = useState(false)
  const local = usePortadaUrl(ejemplarId, tiene && visible)
  const url = local ?? (!tiene && remota && visible && !falloRemota ? remota : null)
  return (
    <div ref={ref} className={css.portada} data-tipo={tipo}>
      {url ? (
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFalloRemota(true)} />
      ) : (
        <div className={css.sinPortada}>
          {!mini && (
            <>
              <span>{titulo}</span>
              <small>{ETIQUETA_TIPO[tipo]}</small>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Botones grandes para elegir una opción (tipo, estado…). */
export function Selector<T extends string>({
  opciones,
  valor,
  onCambio,
  etiqueta,
}: {
  opciones: { valor: T; etiqueta: string }[]
  valor: T
  onCambio: (v: T) => void
  etiqueta: string
}) {
  return (
    <div className={css.selector} role="radiogroup" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          type="button"
          key={o.valor}
          role="radio"
          aria-checked={valor === o.valor}
          className={valor === o.valor ? css.seleccionado : ''}
          onClick={() => onCambio(o.valor)}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  )
}

export function Estrellas({ valor, onCambio }: { valor: number | null; onCambio?: (v: number | null) => void }) {
  return (
    <div className={css.estrellas} aria-label={`Valoración: ${valor ?? 'sin valorar'}`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onCambio ? (
          <button type="button" key={n} onClick={() => onCambio(valor === n ? null : n)} aria-label={`${n} estrellas`}>
            {valor && n <= valor ? '★' : '☆'}
          </button>
        ) : (
          <span key={n}>{valor && n <= valor ? '★' : '☆'}</span>
        ),
      )}
    </div>
  )
}

/**
 * Campo de texto con sugerencias propias (más fiable en iOS que <datalist>).
 * Muestra hasta 6 coincidencias por debajo mientras se escribe.
 */
export function Autocompletar({
  valor,
  onCambio,
  sugerencias,
  placeholder,
  id,
}: {
  valor: string
  onCambio: (v: string) => void
  sugerencias: string[]
  placeholder?: string
  id?: string
}) {
  const [abierto, setAbierto] = useState(false)
  const q = normalizarTexto(valor)
  const coincidencias = sugerencias
    .filter((s) => normalizarTexto(s).includes(q) && s !== valor)
    .slice(0, 6)

  return (
    <div className={css.autocompletar}>
      <input
        id={id}
        value={valor}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => {
          onCambio(e.target.value)
          setAbierto(true)
        }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 150)}
      />
      {abierto && coincidencias.length > 0 && (
        <ul className={css.sugerencias}>
          {coincidencias.map((s) => (
            <li key={s}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onCambio(s)
                  setAbierto(false)
                }}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Proximamente({ titulo, fase }: { titulo: string; fase: number }) {
  return (
    <>
      <Cabecera titulo={titulo} />
      <p className={css.vacio}>Llega en la fase {fase}.</p>
    </>
  )
}
