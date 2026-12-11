/** Nombre de la app, en un solo sitio */
export const NOMBRE_APP = 'EntreLomos'

/**
 * Marca EntreLomos: tres lomos en perspectiva, el central en naranja.
 * `claro` dibuja los lomos laterales en marfil, para fondos azul marino.
 */
export function LogoLomo({ tamano = 32, claro = true }: { tamano?: number; claro?: boolean }) {
  const lateral = claro ? 'var(--marfil)' : 'var(--marino)'
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 64 64" aria-hidden="true">
      <g strokeLinejoin="round" strokeWidth="2">
        {/* Lomo izquierdo, con el corte en diagonal arriba */}
        <path d="M9 25 L20 20 L20 56 L9 51 Z" fill={lateral} stroke={lateral} />
        <path d="M9 18 L20 13 L20 15.5 L9 20.5 Z" fill={lateral} stroke={lateral} />
        {/* Lomo central, más alto */}
        <path d="M26 11 L36 6 L36 54 L26 59 Z" fill="var(--naranja)" stroke="var(--naranja)" />
        {/* Lomo derecho, en perspectiva */}
        <path d="M42 23 L56 16 L56 45 L42 52 Z" fill={lateral} stroke={lateral} />
      </g>
    </svg>
  )
}

export function MarcaLomo({ tamano = 30 }: { tamano?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: tamano * 0.35 }}>
      <LogoLomo tamano={tamano} />
      {/* Mayúsculas y minúsculas: así se lee «Entre Lomos» de un vistazo */}
      <span style={{ fontWeight: 700, fontSize: `min(${tamano * 0.8}px, 6.1vw)`, letterSpacing: '0.01em', lineHeight: 1, whiteSpace: 'nowrap' }}>{NOMBRE_APP}</span>
    </span>
  )
}

/** Iconos de línea, al estilo de la barra inferior de la maqueta. */
const ICONOS = {
  biblioteca: 'M4 20V6M8.5 20V4M13 20V8M17 20l3-13M3 20h18',
  series: 'M4 5h16M4 10h16M4 15h10M4 20h7',
  prestamos: 'M7 7h12l-3-3M17 17H5l3 3',
  mas: 'M5 12h.01M12 12h.01M19 12h.01',
  buscar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  cerrar: 'M6 6l12 12M18 6L6 18',
  lista: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  cuadricula: 'M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z',
  filtros: 'M4 6h16M7 12h10M10 18h4',
  volver: 'M15 5l-7 7 7 7',
  mas_add: 'M12 5v14M5 12h14',
  camara: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  imagen: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
} as const

export type NombreIcono = keyof typeof ICONOS

export function Icono({ nombre, tamano = 24 }: { nombre: NombreIcono; tamano?: number }) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={nombre === 'mas' ? 3.2 : 1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONOS[nombre]} />
    </svg>
  )
}
