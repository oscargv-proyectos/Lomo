import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Autocompletar, Cabecera } from '../../componentes/componentes'
import BuscarEnInternet from '../../componentes/BuscarEnInternet'
import Escaner from '../../componentes/Escaner'
import { Icono } from '../../componentes/marca'
import { db } from '../../db/db'
import { clasificarCodigo, formatearIsbn, limpiarCodigo } from '../../db/normalizar'
import type { DatosEjemplar, Ejemplar, TipoEjemplar } from '../../db/tipos'
import { useGuardado, useValoresUsados } from '../../hooks/hooks'
import { aDatos, buscarDetallado, buscarPorIsbn, combinar, completarSerie, enriquecer, portadasDe, type Criterios, type Resultado } from '../../servicios/busqueda'
import type { Compartido } from '../../servicios/compartir'
import { fotoComoPortada, leerPortada, lineaContieneEditorial } from '../../servicios/ocr'
import { normalizarTexto } from '../../db/normalizar'
import FormularioEjemplar, { datosSiguiente, datosVacios } from '../ejemplar/FormularioEjemplar'
import cssFicha from '../ejemplar/Ficha.module.css'
import cssForm from '../ejemplar/Formulario.module.css'
import css from './Anadir.module.css'

type Origen = 'manual' | 'escaner' | 'busqueda'

interface EstadoFormulario {
  datos: DatosEjemplar
  portadas: string[]
  portadaPropia?: Blob
  /** No se encontró nada en las fuentes: se ofrecen los enlaces para buscar en internet */
  sinDatos?: boolean
  origen: Origen
  mensaje?: string
  existentes?: Ejemplar[]
}

/** Editoriales habituales en España, para reconocerlas en el texto de una portada */
const EDITORIALES_CONOCIDAS = [
  'Planeta Cómic', 'Planeta', 'Norma', 'Panini', 'ECC', 'Ivrea', 'Milky Way', 'Arechi', 'Kodai', 'Tomodomo', 'Distrito Manga',
  'Astiberri', 'Dolmen', 'Salamandra', 'Debolsillo', 'Alfaguara', 'Anagrama', 'Minotauro', 'Nova', 'Destino', 'Seix Barral',
  'Tusquets', 'Ediciones B', 'Plaza & Janés', 'Plaza Janés', 'Booket', 'Austral', 'Siruela', 'Acantilado', 'Lumen', 'Reservoir',
  'Penguin', 'Random House', 'Alianza', 'Cátedra', 'Edelvives', 'Anaya', 'SM', 'Timun Mas', 'Gigamesh', 'Hidra', 'Obscura',
]

const enClaude = import.meta.env.MODE === 'artefacto'

/**
 * Sin sinopsis (normalmente porque Google Books no ha respondido): una pista sencilla,
 * sin tecnicismos. La clave de Google Books es opcional y se explica en el README.
 */
const PISTA_SINOPSIS = 'No se ha encontrado la sinopsis: puedes leerla de la contraportada con «Leer con la cámara».'
const AVISO_SIN_CONEXION = enClaude
  ? 'La vista de prueba dentro de Claude no puede conectarse a otras webs. La búsqueda funciona en la versión instalada.'
  : 'No se pudo contactar con Open Library ni Google Books. Revisa la conexión.'

export default function Anadir() {
  const navegar = useNavigate()
  const [ultimoTipo, setUltimoTipo] = useGuardado<TipoEjemplar>('ultimoTipo', 'libro', 'local')
  const [escaneando, setEscaneando] = useState(false)
  const [consulta, setConsulta] = useState('')
  const [autor, setAutor] = useState('')
  const [editorial, setEditorial] = useState('')
  const [soloEspanol, setSoloEspanol] = useGuardado<boolean>('soloEspanol', true, 'local')
  const [filtrosQuitados, setFiltrosQuitados] = useState<string[]>([])
  const [fotoPortada, setFotoPortada] = useState<Blob | null>(null)
  const [lineasPortada, setLineasPortada] = useState<string[]>([])
  const [leyendo, setLeyendo] = useState<number | null>(null)
  /** ISBN escaneado que no está en las fuentes: se conserva al buscar por título */
  const [isbnPendiente, setIsbnPendiente] = useState('')
  const editorialesUsadas = useValoresUsados('editorial')
  const [buscando, setBuscando] = useState(false)
  const [error, setError] = useState('')
  const [resultados, setResultados] = useState<Resultado[] | null>(null)
  const ubicacionRuta = useLocation()
  // Desde una serie se llega con la serie y el número ya puestos
  const [formulario, setFormulario] = useState<EstadoFormulario | null>(() => {
    const manual = (ubicacionRuta.state as { manual?: Partial<DatosEjemplar> } | null)?.manual
    return manual ? { datos: { ...datosVacios(manual.tipo ?? ultimoTipo), ...manual }, portadas: [], origen: 'manual' } : null
  })
  const [clave, setClave] = useState(0)
  const [aviso, setAviso] = useState('')

  // Llegada desde «Compartir» (Amazon u otra app): se busca sola
  useEffect(() => {
    const c = (ubicacionRuta.state as { compartido?: Compartido } | null)?.compartido
    if (!c) return
    // Se limpia el estado para que volver atrás no repita la búsqueda
    navegar('.', { replace: true, state: null })
    if (c.isbn) procesarCodigo(c.isbn, 'busqueda', { titulo: c.tituloBusqueda, autor: c.autor })
    else {
      setConsulta(c.tituloBusqueda)
      setAutor(c.autor)
      buscarCon({ titulo: c.tituloBusqueda, autor: c.autor, editorial: '', soloEspanol })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
  async function procesarCodigo(entrada: string, origen: Origen, pista?: { titulo: string; autor: string }) {
    setEscaneando(false)
    setError('')
    setIsbnPendiente('')
    const { isbn, codigoBarras } = clasificarCodigo(entrada)

    if (!isbn) {
      abrirFormulario({
        datos: { ...base(), codigoBarras },
        portadas: [],
        origen,
        sinDatos: true,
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
      const r = await completarSerie(combinar(busqueda.resultados))
      const datosEncontrados = aDatos({ ...r, isbn }, conIsbn)
      abrirFormulario({
        datos: datosEncontrados,
        portadas: portadasDe(busqueda.resultados),
        origen,
        mensaje:
          `Datos de ${[...new Set(busqueda.resultados.map((x) => x.fuente))].join(' y ')}. Revisa el tipo y los autores antes de guardar.` +
          (datosEncontrados.sinopsis ? '' : ` ${PISTA_SINOPSIS}`),
        existentes,
      })
    } else if (busqueda.errores.length === 2) {
      abrirFormulario({ datos: conIsbn, portadas: [], origen, sinDatos: true, mensaje: `${AVISO_SIN_CONEXION} El ISBN ${formatearIsbn(isbn)} ya está puesto.`, existentes })
    } else {
      // No está en las fuentes (suele ser una edición muy nueva): se ofrece buscar por título
      // con otra edición del mismo libro, conservando este ISBN
      setIsbnPendiente(isbn)
      setResultados(null)
      // Si llega desde «Compartir» ya sabemos el título: se busca directamente otra edición
      if (pista?.titulo) {
        setConsulta(pista.titulo)
        setAutor(pista.autor)
        await buscarCon({ titulo: pista.titulo, autor: pista.autor, editorial: '', soloEspanol })
        return
      }
      setConsulta('')
      setError(
        `El ISBN ${formatearIsbn(isbn)} no está en Google Books ni en Open Library (pasa con ediciones recientes o españolas). ` +
          'Escribe el título: se usarán los datos y la portada de otra edición, pero se guardará tu ISBN.',
      )
      if (existentes.length) setError((e) => `${e} Ojo: ya tienes un ejemplar con este ISBN.`)
      setTimeout(() => document.getElementById('consulta')?.focus(), 50)
    }
  }

  async function buscarCon(criterios: Criterios) {
    setBuscando(true)
    setError('')
    setResultados(null)
    const busqueda = await buscarDetallado(criterios)
    setBuscando(false)
    setFiltrosQuitados(busqueda.filtrosQuitados)
    if (busqueda.errores.length === 2) setError(AVISO_SIN_CONEXION)
    else if (!busqueda.resultados.length) setError('Sin resultados. Prueba con menos palabras del título o rellénalo a mano.')
    setResultados(busqueda.resultados)
  }

  async function buscar(e: FormEvent) {
    e.preventDefault()
    const q = consulta.trim()
    if (!q) return
    // Si parece un código (solo cifras, guiones o X), se trata como tal
    const codigo = limpiarCodigo(q)
    if (/^[\d\s-]+X?$/i.test(q) && codigo.length >= 8) {
      setIsbnPendiente('')
      await procesarCodigo(q, 'busqueda')
      return
    }
    await buscarCon({ titulo: q, autor: autor.trim(), editorial: editorial.trim(), soloEspanol })
  }

  /** Foto de la portada: se lee el texto, se busca con él y la foto queda como portada. */
  async function buscarPorFoto(archivo: File | undefined) {
    if (!archivo) return
    setError('')
    setResultados(null)
    setFotoPortada(archivo)
    setLeyendo(0)
    try {
      const lectura = await leerPortada(archivo, setLeyendo)
      setLeyendo(null)
      if (!lectura.sugerencia) {
        setError('No se ha podido leer el título en la foto. Escríbelo tú: la foto se usará igualmente como portada.')
        return
      }
      // Si alguna línea es una editorial conocida, va a su campo
      // Se prueban primero las más largas ("Planeta Cómic" antes que "Planeta")
      const conocidas = [...new Set([...editorialesUsadas, ...EDITORIALES_CONOCIDAS])].sort((a, b) => b.length - a.length)
      const lineaEditorial = lectura.lineas.find((l) => conocidas.some((e) => lineaContieneEditorial(l, e)))
      const ed = lineaEditorial ? conocidas.find((e) => lineaContieneEditorial(lineaEditorial, e))! : ''
      setConsulta(lectura.sugerencia)
      setEditorial(ed)
      setAutor('')
      setLineasPortada(lectura.lineas.filter((l) => l !== lineaEditorial))
      await buscarCon({ titulo: lectura.sugerencia, autor: '', editorial: ed, soloEspanol })
    } catch {
      setLeyendo(null)
      setError(
        enClaude
          ? 'La lectura de portadas necesita descargar el lector de texto, y la vista de prueba de Claude no puede. Funciona en la versión instalada.'
          : 'No se pudo leer la foto. Comprueba la conexión (la primera vez se descarga el lector de texto) o escribe el título.',
      )
    }
  }

  function elegirResultado(r: Resultado) {
    const conFoto = fotoPortada
    const isbnPropio = isbnPendiente
    ;(async () => {
      const datos = aDatos(await enriquecer(r), base())
      abrirFormulario({
        // Con un ISBN escaneado se conserva el tuyo; el año de otra edición no vale
        datos: isbnPropio ? { ...datos, isbn: isbnPropio, anio: null } : datos,
        portadas: r.portadaUrl ? [r.portadaUrl] : [],
        portadaPropia: conFoto ? await fotoComoPortada(conFoto) : undefined,
        origen: 'busqueda',
        mensaje:
          (isbnPropio
            ? `Datos de otra edición (${r.fuente}). Se guarda tu ISBN ${formatearIsbn(isbnPropio)}; revisa editorial y año.`
            : `Datos de ${r.fuente}. Revisa el tipo y los autores antes de guardar.`) + (datos.sinopsis ? '' : ` ${PISTA_SINOPSIS}`),
      })
      const isbnFinal = isbnPropio || r.isbn
      if (isbnFinal) {
        const existentes = await db.ejemplares.where('isbn').equals(isbnFinal).toArray()
        if (existentes.length) setFormulario((f) => (f ? { ...f, existentes } : f))
      }
    })()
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
      setAutor('')
      setEditorial('')
      setFotoPortada(null)
      setLineasPortada([])
      setIsbnPendiente('')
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
          {formulario.sinDatos && (formulario.datos.isbn || formulario.datos.codigoBarras) && (
            <div className={css.internetFormulario}>
              <BuscarEnInternet isbn={formulario.datos.isbn || formulario.datos.codigoBarras} />
            </div>
          )}
          <FormularioEjemplar
            key={clave}
            inicial={formulario.datos}
            portadasCandidatas={formulario.portadas}
            portadaInicial={formulario.portadaPropia}
            onGuardado={alGuardar}
          />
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

          <label className={`boton ${css.foto}`}>
            <Icono nombre="camara" tamano={22} />
            Buscar por foto de la portada
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => buscarPorFoto(e.target.files?.[0])} />
          </label>

          <form className={css.buscador} onSubmit={buscar}>
            <h2>O busca por ISBN o título</h2>
            <label htmlFor="consulta">Título o ISBN</label>
            <input
              id="consulta"
              type="search"
              enterKeyHint="search"
              placeholder="Ej.: El nombre del viento"
              value={consulta}
              onChange={(e) => setConsulta(e.target.value)}
            />
            {isbnPendiente && (
              <div className={css.pendiente}>
                <span>Se guardará el ISBN {formatearIsbn(isbnPendiente)}</span>
                <button type="button" onClick={() => setIsbnPendiente('')} aria-label="No usar este ISBN">
                  ✕
                </button>
              </div>
            )}
            {lineasPortada.length > 0 && (
              <div className={css.lineas}>
                <small>Otro texto de la portada. Toca el que sea el autor:</small>
                <div>
                  {lineasPortada.map((l) => (
                    <button type="button" key={l} aria-pressed={autor === l} onClick={() => setAutor(autor === l ? '' : l)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className={css.dosCampos}>
              <div>
                <label htmlFor="autorBusqueda">Autor (opcional)</label>
                <input id="autorBusqueda" value={autor} onChange={(e) => setAutor(e.target.value)} />
              </div>
              <div>
                <label htmlFor="editorialBusqueda">Editorial (opcional)</label>
                <Autocompletar id="editorialBusqueda" valor={editorial} onCambio={setEditorial} sugerencias={[...new Set([...editorialesUsadas, ...EDITORIALES_CONOCIDAS])]} />
              </div>
            </div>
            <label className={css.casilla}>
              <input type="checkbox" checked={soloEspanol} onChange={(e) => setSoloEspanol(e.target.checked)} />
              Solo ediciones en español
            </label>
            <button className="boton boton-principal" disabled={buscando || !consulta.trim()}>
              <Icono nombre="buscar" tamano={20} /> Buscar
            </button>
          </form>

          {leyendo !== null && <p className={css.estado}>Leyendo el texto de la portada… {Math.round(leyendo * 100)} %</p>}
          {fotoPortada && leyendo === null && <p className={css.estado}>Tu foto se usará como portada del ejemplar que elijas.</p>}
          {buscando && <p className={css.estado}>Buscando en Open Library y Google Books…</p>}
          {error && <p className={css.error}>{error}</p>}
          {resultados && resultados.length > 0 && filtrosQuitados.length > 0 && (
            <p className={css.error}>Sin resultados con todos los datos; se muestran quitando: {filtrosQuitados.join(', ')}.</p>
          )}

          {resultados && resultados.length > 0 && (
            <ul className={css.resultados}>
              {resultados.map((r, i) => (
                <li key={i}>
                  <button onClick={() => elegirResultado(r)}>
                    <div className={css.miniatura}>{r.portadaUrl && <img src={r.portadaUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}</div>
                    <div className={css.textoResultado}>
                      <strong>{r.titulo}</strong>
                      {r.autores.length > 0 && <span>{r.autores.join(', ')}</span>}
                      <span>
                        {r.editorial && (
                          <em className={editorial && normalizarTexto(r.editorial).includes(normalizarTexto(editorial)) ? css.coincide : ''}>{r.editorial}</em>
                        )}
                        {[r.anio, r.idioma]
                          .filter(Boolean)
                          .map((x, i) => (i === 0 && !r.editorial ? String(x) : ` · ${x}`))
                          .join('')}
                      </span>
                      <small>{r.fuente}</small>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {(resultados !== null || isbnPendiente) && error !== AVISO_SIN_CONEXION && (
            <BuscarEnInternet titulo={consulta} autor={autor} editorial={editorial} isbn={isbnPendiente} />
          )}

          <button
            className={`boton ${css.manual}`}
            onClick={() => abrirFormulario({ datos: { ...base(), isbn: isbnPendiente }, portadas: [], origen: 'manual' })}
          >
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
