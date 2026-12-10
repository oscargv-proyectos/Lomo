import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Cabecera } from '../../componentes/componentes'
import Escaner from '../../componentes/Escaner'
import { Icono } from '../../componentes/marca'
import { db } from '../../db/db'
import { clasificarCodigo, formatearIsbn, limpiarCodigo } from '../../db/normalizar'
import type { DatosEjemplar, Ejemplar, TipoEjemplar } from '../../db/tipos'
import { useGuardado } from '../../hooks/hooks'
import { aDatos, buscarPorIsbn, buscarPorTitulo, combinar, portadasDe, type Resultado } from '../../servicios/busqueda'
import FormularioEjemplar, { datosSiguiente, datosVacios } from '../ejemplar/FormularioEjemplar'
import cssFicha from '../ejemplar/Ficha.module.css'
import cssForm from '../ejemplar/Formulario.module.css'
import css from './Anadir.module.css'

type Origen = 'manual' | 'escaner' | 'busqueda'

interface EstadoFormulario {
  datos: DatosEjemplar
  portadas: string[]
  origen: Origen
  mensaje?: string
  existentes?: Ejemplar[]
}

const enClaude = import.meta.env.MODE === 'artefacto'
const AVISO_SIN_CONEXION = enClaude
  ? 'La vista de prueba dentro de Claude no puede conectarse a otras webs. La búsqueda funciona en la versión instalada.'
  : 'No se pudo contactar con Open Library ni Google Books. Revisa la conexión.'

export default function Anadir() {
  const navegar = useNavigate()
  const [ultimoTipo, setUltimoTipo] = useGuardado<TipoEjemplar>('ultimoTipo', 'libro', 'local')
  const [escaneando, setEscaneando] = useState(false)
  const [consulta, setConsulta] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [error, setError] = useState('')
  const [resultados, setResultados] = useState<Resultado[] | null>(null)
  const [formulario, setFormulario] = useState<EstadoFormulario | null>(null)
  const [clave, setClave] = useState(0)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(''), 2500)
    return () => clearTimeout(t)
  }, [aviso])

  const base = () => datosVacios(ultimoTipo)

  function abrirFormulario(estado: EstadoFormulario) {
    setFormulario(estado)
    setClave((k) => k + 1)
    setResultados(null)
    window.scrollTo({ top: 0 })
  }

  /** Código escaneado o tecleado: ISBN → se busca; otro código → formulario manual. */
  async function procesarCodigo(entrada: string, origen: Origen) {
    setEscaneando(false)
    setError('')
    const { isbn, codigoBarras } = clasificarCodigo(entrada)

    if (!isbn) {
      abrirFormulario({
        datos: { ...base(), codigoBarras },
        portadas: [],
        origen,
        mensaje: `El código ${codigoBarras} no es un ISBN (suele pasar con las grapas). Open Library y Google Books no lo tienen: rellénalo a mano.`,
        existentes: await db.ejemplares.where('codigoBarras').equals(codigoBarras).toArray(),
      })
      return
    }

    setBuscando(true)
    const [existentes, busqueda] = await Promise.all([db.ejemplares.where('isbn').equals(isbn).toArray(), buscarPorIsbn(isbn)])
    setBuscando(false)

    const conIsbn = { ...base(), isbn }
    if (busqueda.resultados.length) {
      const r = combinar(busqueda.resultados)
      abrirFormulario({
        datos: aDatos({ ...r, isbn }, conIsbn),
        portadas: portadasDe(busqueda.resultados),
        origen,
        mensaje: `Datos de ${[...new Set(busqueda.resultados.map((x) => x.fuente))].join(' y ')}. Revisa el tipo y los autores antes de guardar.`,
        existentes,
      })
    } else {
      const sinConexion = busqueda.errores.length === 2
      abrirFormulario({
        datos: conIsbn,
        portadas: [],
        origen,
        mensaje: sinConexion
          ? `${AVISO_SIN_CONEXION} El ISBN ${formatearIsbn(isbn)} ya está puesto.`
          : `No se encontró el ISBN ${formatearIsbn(isbn)} en Open Library ni en Google Books. Es habitual con manga y cómic editados en España: rellénalo a mano.`,
        existentes,
      })
    }
  }

  async function buscar(e: FormEvent) {
    e.preventDefault()
    const q = consulta.trim()
    if (!q) return
    // Si parece un código (solo cifras, guiones o X), se trata como tal
    const codigo = limpiarCodigo(q)
    if (/^[\d\s-]+X?$/i.test(q) && codigo.length >= 8) {
      await procesarCodigo(q, 'busqueda')
      return
    }
    setBuscando(true)
    setError('')
    const busqueda = await buscarPorTitulo(q)
    setBuscando(false)
    if (busqueda.errores.length === 2) setError(AVISO_SIN_CONEXION)
    else if (!busqueda.resultados.length) setError('Sin resultados. Prueba con otras palabras o rellénalo a mano.')
    setResultados(busqueda.resultados)
  }

  function elegirResultado(r: Resultado) {
    abrirFormulario({
      datos: aDatos(r, base()),
      portadas: r.portadaUrl ? [r.portadaUrl] : [],
      origen: 'busqueda',
      mensaje: `Datos de ${r.fuente}. Revisa el tipo y los autores antes de guardar.`,
    })
  }

  function alGuardar(id: string, datos: DatosEjemplar, otro: boolean) {
    setUltimoTipo(datos.tipo)
    if (!otro) {
      navegar(`/ejemplar/${id}`, { replace: true })
      return
    }
    setAviso(`Guardado: ${datos.titulo}`)
    if (formulario?.origen === 'manual') {
      // A mano: siguiente número de la misma serie
      abrirFormulario({ datos: datosSiguiente(datos), portadas: [], origen: 'manual' })
    } else {
      // Escaneando o buscando: se vuelve a empezar, y si se escaneaba se reabre la cámara
      setFormulario(null)
      setConsulta('')
      if (formulario?.origen === 'escaner') setEscaneando(true)
    }
  }

  return (
    <>
      <Cabecera titulo={formulario ? 'Añadir ejemplar' : 'Añadir'} volver={!!formulario}>
        {formulario && (
          <button className="boton" onClick={() => setFormulario(null)}>
            Cancelar
          </button>
        )}
      </Cabecera>
      {aviso && <div className={cssFicha.toast}>{aviso}</div>}
      {escaneando && <Escaner onCodigo={(c) => procesarCodigo(c, 'escaner')} onCerrar={() => setEscaneando(false)} />}

      {formulario ? (
        <>
          {formulario.existentes && formulario.existentes.length > 0 && (
            <div className={`${cssForm.mensaje} ${cssForm.avisoMensaje}`}>
              <strong>Ya tienes este código:</strong>
              <ul>
                {formulario.existentes.map((e) => (
                  <li key={e.id}>
                    <Link to={`/ejemplar/${e.id}`}>{e.titulo}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {formulario.mensaje && <p className={cssForm.mensaje}>{formulario.mensaje}</p>}
          <FormularioEjemplar key={clave} inicial={formulario.datos} portadasCandidatas={formulario.portadas} onGuardado={alGuardar} />
        </>
      ) : (
        <div className={css.inicio}>
          <button className={css.escanear} onClick={() => setEscaneando(true)} disabled={buscando}>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M16 8v8" />
            </svg>
            <span>
              <strong>Escanear código de barras</strong>
              <small>Busca los datos y la portada solo</small>
            </span>
          </button>

          <form className={css.buscador} onSubmit={buscar}>
            <label htmlFor="consulta">O busca por ISBN o título</label>
            <div>
              <input
                id="consulta"
                type="search"
                enterKeyHint="search"
                placeholder="Ej.: 9788491465331 o Dune Herbert"
                value={consulta}
                onChange={(e) => setConsulta(e.target.value)}
              />
              <button className="boton boton-principal" disabled={buscando || !consulta.trim()} aria-label="Buscar">
                <Icono nombre="buscar" tamano={22} />
              </button>
            </div>
          </form>

          {buscando && <p className={css.estado}>Buscando en Open Library y Google Books…</p>}
          {error && <p className={css.error}>{error}</p>}

          {resultados && resultados.length > 0 && (
            <ul className={css.resultados}>
              {resultados.map((r, i) => (
                <li key={i}>
                  <button onClick={() => elegirResultado(r)}>
                    <div className={css.miniatura}>{r.portadaUrl && <img src={r.portadaUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}</div>
                    <div className={css.textoResultado}>
                      <strong>{r.titulo}</strong>
                      {r.autores.length > 0 && <span>{r.autores.join(', ')}</span>}
                      <span>{[r.editorial, r.anio, r.idioma].filter(Boolean).join(' · ')}</span>
                      <small>{r.fuente}</small>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button className={`boton ${css.manual}`} onClick={() => abrirFormulario({ datos: base(), portadas: [], origen: 'manual' })}>
            Rellenar a mano
          </button>
          <p className={css.consejo}>
            Para manga y cómic editados en España suele ir más rápido a mano: «Guardar y otro» mantiene la serie y avanza el número.
          </p>
        </div>
      )}
    </>
  )
}
