import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { Autocompletar, Estrellas, Selector } from '../../componentes/componentes'
import { Icono } from '../../componentes/marca'
import { buscarDuplicados, db, guardarEjemplar } from '../../db/db'
import { clasificarCodigo, formatearIsbn, hoy, limpiarCodigo, textoANumero } from '../../db/normalizar'
import { ESTADOS, FORMATOS, TIPOS, type Autor, type DatosEjemplar, type Ejemplar, type TipoEjemplar } from '../../db/tipos'
import { useBlobUrl, useNombresAutores, usePortadaUrl, useValoresUsados } from '../../hooks/hooks'
import { reducirImagen } from '../../servicios/portadas'
import { descargarPortada } from '../../servicios/busqueda'
import { leerSinopsis } from '../../servicios/ocr'
import css from './Formulario.module.css'

const FORMATOS_POR_TIPO: Record<TipoEjemplar, string[]> = {
  libro: ['rústica', 'tapa dura', 'bolsillo'],
  manga: ['tankōbon', 'kanzenban', 'integral'],
  comic: ['grapa', 'tomo', 'integral', 'omnibus'],
  'novela-grafica': ['tapa dura', 'rústica', 'integral'],
}

export function datosVacios(tipo: TipoEjemplar = 'libro'): DatosEjemplar {
  return {
    tipo,
    titulo: '',
    autores: [],
    editorial: '',
    isbn: '',
    codigoBarras: '',
    anio: null,
    idioma: 'español',
    serieNombre: '',
    numero: null,
    formato: '',
    estado: 'pendiente',
    valoracion: null,
    fechaLectura: null,
    ubicacion: '',
    precio: null,
    notas: '',
    sinopsis: '',
    portadaUrl: '',
  }
}

/** Datos para "Guardar y añadir otro": se mantiene lo común de una serie y se avanza el número. */
export function datosSiguiente(d: DatosEjemplar): DatosEjemplar {
  return {
    ...datosVacios(d.tipo),
    serieNombre: d.serieNombre,
    numero: d.numero !== null && Number.isInteger(d.numero) ? d.numero + 1 : null,
    formato: d.formato,
    editorial: d.editorial,
    autores: d.autores,
    idioma: d.idioma,
    ubicacion: d.ubicacion,
    estado: d.estado,
    fechaLectura: d.estado === 'leido' ? d.fechaLectura : null,
  }
}

const separar = (texto: string) =>
  texto
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
const nombresDe = (autores: Autor[], rol: Autor['rol']) =>
  autores
    .filter((a) => a.rol === rol)
    .map((a) => a.nombre)
    .join(', ')

const esCómicLike = (t: TipoEjemplar) => t !== 'libro'

interface Props {
  inicial: DatosEjemplar
  id?: string // si se edita
  /** Portadas encontradas en internet; se descarga la primera que funcione */
  portadasCandidatas?: string[]
  /** Foto propia ya hecha (p. ej. al buscar por portada); tiene prioridad sobre las de internet */
  portadaInicial?: Blob
  onGuardado: (id: string, datos: DatosEjemplar, otro: boolean) => void
}

export default function FormularioEjemplar({ inicial, id, onGuardado, portadasCandidatas = [], portadaInicial }: Props) {
  const [d, setD] = useState(inicial)
  const [codigo, setCodigo] = useState(inicial.isbn || inicial.codigoBarras)
  const [autorTxt, setAutorTxt] = useState(nombresDe(inicial.autores, 'autor'))
  const [guionTxt, setGuionTxt] = useState(nombresDe(inicial.autores, 'guion'))
  const [dibujoTxt, setDibujoTxt] = useState(nombresDe(inicial.autores, 'dibujo'))
  const [numeroTxt, setNumeroTxt] = useState(inicial.numero?.toString() ?? '')
  const [anioTxt, setAnioTxt] = useState(inicial.anio?.toString() ?? '')
  const [precioTxt, setPrecioTxt] = useState(inicial.precio?.toString().replace('.', ',') ?? '')
  // undefined = no se toca la portada guardada; null = quitarla; Blob = nueva
  const [portada, setPortada] = useState<Blob | null | undefined>(portadaInicial)
  const [origenPortada, setOrigenPortada] = useState<'foto' | 'url'>('foto')
  const [candidatas] = useState(portadasCandidatas)
  const [elegida, setElegida] = useState<string | null>(null)
  const [descargando, setDescargando] = useState(false)
  const [leyendoSinopsis, setLeyendoSinopsis] = useState<number | null>(null)
  const [avisoSinopsis, setAvisoSinopsis] = useState('')
  const [duplicados, setDuplicados] = useState<Ejemplar[] | null>(null)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const otroRef = useRef(false)

  const urlGuardada = usePortadaUrl(id, portada === undefined)
  const urlNueva = useBlobUrl(portada)
  // Portada remota de respaldo cuando no se pudo descargar
  const urlPortada = (portada === undefined ? urlGuardada : urlNueva) ?? (portada !== null && d.portadaUrl ? d.portadaUrl : null)

  /** Descarga una portada de internet; si falla, se guarda su dirección como respaldo. */
  async function usarCandidata(url: string): Promise<boolean> {
    setDescargando(true)
    setElegida(url)
    try {
      setPortada(await descargarPortada(url))
      setOrigenPortada('url')
      setD((p) => ({ ...p, portadaUrl: '' }))
      return true
    } catch {
      return false
    } finally {
      setDescargando(false)
    }
  }

  // Al llegar con resultados de búsqueda, se prueba cada portada hasta que una se descarga
  useEffect(() => {
    if (!candidatas.length || portadaInicial) return
    let cancelado = false
    ;(async () => {
      for (const url of candidatas) {
        if (cancelado) return
        if (await usarCandidata(url)) return
      }
      if (!cancelado) {
        setElegida(candidatas[0])
        setD((p) => ({ ...p, portadaUrl: candidatas[0] }))
      }
    })()
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidatas])

  const series = useLiveQuery(() => db.series.orderBy('nombreNorm').toArray(), []) ?? []
  const editoriales = useValoresUsados('editorial')
  const idiomas = useValoresUsados('idioma')
  const ubicaciones = useValoresUsados('ubicacion')
  const formatosPropios = useValoresUsados('formato')
  const formatosUsados = [...new Set([...FORMATOS, ...formatosPropios])]
  const nombresAutores = useNombresAutores()

  const cambiar = <K extends keyof DatosEjemplar>(campo: K, valor: DatosEjemplar[K]) => setD((p) => ({ ...p, [campo]: valor }))

  function cambiarTipo(tipo: TipoEjemplar) {
    // Al pasar de libro a cómic (o al revés) se conserva lo escrito en autores
    if (esCómicLike(tipo) && !esCómicLike(d.tipo) && !guionTxt && !dibujoTxt) setGuionTxt(autorTxt)
    if (!esCómicLike(tipo) && esCómicLike(d.tipo) && !autorTxt) setAutorTxt(guionTxt)
    cambiar('tipo', tipo)
  }

  function cambiarEstado(estado: DatosEjemplar['estado']) {
    setD((p) => ({
      ...p,
      estado,
      fechaLectura: estado === 'leido' ? (p.fechaLectura ?? hoy()) : null,
      valoracion: estado === 'pendiente' ? null : p.valoracion,
    }))
  }

  async function elegirFoto(archivo: File | undefined) {
    if (!archivo) return
    try {
      setPortada(await reducirImagen(archivo))
      setOrigenPortada('foto')
      setD((p) => ({ ...p, portadaUrl: '' }))
    } catch {
      setError('No se pudo leer la imagen. Prueba con otra foto (JPG o PNG).')
    }
  }

  /** Foto de la contraportada o la solapa → texto en el campo Sinopsis. */
  async function leerSinopsisDeFoto(archivo: File | undefined) {
    if (!archivo) return
    setAvisoSinopsis('')
    setLeyendoSinopsis(0)
    try {
      const texto = await leerSinopsis(archivo, setLeyendoSinopsis)
      if (!texto) {
        setAvisoSinopsis('No se ha encontrado texto legible. Prueba con la foto más cerca, recta y sin reflejos.')
        return
      }
      // Si ya había algo, se añade debajo (por si la sinopsis sigue en la solapa)
      setD((p) => ({ ...p, sinopsis: p.sinopsis.trim() ? `${p.sinopsis.trim()}\n\n${texto}` : texto }))
      setAvisoSinopsis('Revisa el texto: puede haber alguna letra mal leída.')
    } catch {
      setAvisoSinopsis(
        import.meta.env.MODE === 'artefacto'
          ? 'La vista de prueba de Claude no puede descargar el lector de texto. Funciona en la versión instalada.'
          : 'No se pudo leer la foto. La primera vez hace falta conexión para descargar el lector de texto.',
      )
    } finally {
      setLeyendoSinopsis(null)
    }
  }

  function construirDatos(): DatosEjemplar {
    const autores: Autor[] = esCómicLike(d.tipo)
      ? [...separar(guionTxt).map((nombre) => ({ nombre, rol: 'guion' as const })), ...separar(dibujoTxt).map((nombre) => ({ nombre, rol: 'dibujo' as const }))]
      : separar(autorTxt).map((nombre) => ({ nombre, rol: 'autor' as const }))
    const numero = textoANumero(numeroTxt)
    let titulo = d.titulo.trim()
    // Grapas y tomos sin título propio: "Serie nº"
    if (!titulo && d.serieNombre.trim()) titulo = numero !== null ? `${d.serieNombre.trim()} ${numero}` : d.serieNombre.trim()
    const { isbn, codigoBarras } = codigo.trim() ? clasificarCodigo(codigo) : { isbn: '', codigoBarras: '' }
    const anio = textoANumero(anioTxt)
    return {
      ...d,
      titulo,
      autores,
      numero,
      isbn,
      codigoBarras,
      anio: anio !== null ? Math.round(anio) : null,
      precio: textoANumero(precioTxt),
      editorial: d.editorial.trim(),
      idioma: d.idioma.trim(),
      ubicacion: d.ubicacion.trim(),
      serieNombre: d.serieNombre.trim(),
      sinopsis: d.sinopsis.trim(),
      portadaUrl: portada ? '' : d.portadaUrl,
    }
  }

  async function guardar(datos: DatosEjemplar, otro: boolean) {
    setGuardando(true)
    try {
      const nuevoId = await guardarEjemplar(datos, { id, portada, origenPortada })
      onGuardado(nuevoId, datos, otro)
    } catch (e) {
      setError('No se pudo guardar: ' + (e instanceof Error ? e.message : String(e)))
      setGuardando(false)
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    const datos = construirDatos()
    if (!datos.titulo) {
      setError('Pon un título, o al menos el nombre de la serie.')
      return
    }
    const dups = await buscarDuplicados(datos, id)
    if (dups.length) {
      setDuplicados(dups)
      return
    }
    await guardar(datos, otroRef.current)
  }

  const codigoLimpio = limpiarCodigo(codigo)
  const clasificado = codigoLimpio ? clasificarCodigo(codigoLimpio) : null
  const comicLike = esCómicLike(d.tipo)

  return (
    <form className={css.formulario} onSubmit={enviar}>
      <Selector etiqueta="Tipo" opciones={TIPOS} valor={d.tipo} onCambio={cambiarTipo} />

      <div className={css.filaPortada}>
        <div className={css.portada}>
          {urlPortada ? <img src={urlPortada} alt="Portada" referrerPolicy="no-referrer" /> : <span>{descargando ? 'Buscando…' : 'Sin portada'}</span>}
        </div>
        <div className={css.botonesPortada}>
          <label className="boton">
            <Icono nombre="camara" tamano={20} /> Hacer foto
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => elegirFoto(e.target.files?.[0])} />
          </label>
          <label className="boton">
            <Icono nombre="imagen" tamano={20} /> Galería
            <input type="file" accept="image/*" hidden onChange={(e) => elegirFoto(e.target.files?.[0])} />
          </label>
          {urlPortada && (
            <button
              type="button"
              className="boton boton-peligro"
              onClick={() => {
                setPortada(null)
                setElegida(null)
                setD((p) => ({ ...p, portadaUrl: '' }))
              }}
            >
              Quitar
            </button>
          )}
        </div>
      </div>

      {(candidatas.length > 1 || (portadaInicial && candidatas.length > 0)) && (
        <div className={css.candidatas}>
          <small>{portadaInicial ? 'Se usa tu foto. Portadas de internet, por si prefieres una:' : 'Portadas encontradas: toca para elegir'}</small>
          <div>
            {candidatas.map((u) => (
              <button type="button" key={u} className={elegida === u ? css.candidataActiva : ''} onClick={() => usarCandidata(u)} disabled={descargando}>
                <img src={u} alt="" referrerPolicy="no-referrer" />
              </button>
            ))}
          </div>
        </div>
      )}

      <Campo etiqueta="Título" htmlFor="titulo">
        <input
          id="titulo"
          value={d.titulo}
          onChange={(e) => cambiar('titulo', e.target.value)}
          placeholder={d.serieNombre ? 'Vacío = serie y número' : ''}
          enterKeyHint="next"
        />
      </Campo>

      <div className={css.fila}>
        <Campo etiqueta="Serie" htmlFor="serie" crece>
          <Autocompletar id="serie" valor={d.serieNombre} onCambio={(v) => cambiar('serieNombre', v)} sugerencias={series.map((s) => s.nombre)} />
        </Campo>
        <Campo etiqueta="Número" htmlFor="numero" estrecho>
          <input id="numero" inputMode="decimal" value={numeroTxt} onChange={(e) => setNumeroTxt(e.target.value)} />
        </Campo>
      </div>

      <Campo etiqueta="Formato" htmlFor="formato">
        <Autocompletar id="formato" valor={d.formato} onCambio={(v) => cambiar('formato', v)} sugerencias={formatosUsados} />
        <div className={css.chips}>
          {FORMATOS_POR_TIPO[d.tipo].map((f) => (
            <button type="button" key={f} className={d.formato === f ? css.chipActivo : ''} onClick={() => cambiar('formato', d.formato === f ? '' : f)}>
              {f}
            </button>
          ))}
        </div>
      </Campo>

      {comicLike ? (
        <>
          <Campo etiqueta="Guion" htmlFor="guion" ayuda="Varios: sepáralos con comas">
            <Autocompletar id="guion" valor={guionTxt} onCambio={setGuionTxt} sugerencias={nombresAutores} />
          </Campo>
          <Campo etiqueta="Dibujo" htmlFor="dibujo">
            <div className={css.fila}>
              <div className={css.crece}>
                <Autocompletar id="dibujo" valor={dibujoTxt} onCambio={setDibujoTxt} sugerencias={nombresAutores} />
              </div>
              <button type="button" className="boton" onClick={() => setDibujoTxt(guionTxt)} disabled={!guionTxt}>
                = guion
              </button>
            </div>
          </Campo>
        </>
      ) : (
        <Campo etiqueta="Autor" htmlFor="autor" ayuda="Varios: sepáralos con comas">
          <Autocompletar id="autor" valor={autorTxt} onCambio={setAutorTxt} sugerencias={nombresAutores} />
        </Campo>
      )}

      <Campo etiqueta="Editorial" htmlFor="editorial">
        <Autocompletar id="editorial" valor={d.editorial} onCambio={(v) => cambiar('editorial', v)} sugerencias={editoriales} />
      </Campo>

      <Campo etiqueta="Estado de lectura">
        <Selector etiqueta="Estado" opciones={ESTADOS} valor={d.estado} onCambio={cambiarEstado} />
      </Campo>

      {d.estado !== 'pendiente' && (
        <div className={css.fila}>
          <Campo etiqueta="Valoración">
            <Estrellas valor={d.valoracion} onCambio={(v) => cambiar('valoracion', v)} />
          </Campo>
          {d.estado === 'leido' && (
            <Campo etiqueta="Leído el" htmlFor="fechaLectura" crece>
              <input id="fechaLectura" type="date" value={d.fechaLectura ?? ''} onChange={(e) => cambiar('fechaLectura', e.target.value || null)} />
            </Campo>
          )}
        </div>
      )}

      <Campo etiqueta="Ubicación" htmlFor="ubicacion" ayuda="Estantería, caja… lo que te sirva para encontrarlo">
        <Autocompletar id="ubicacion" valor={d.ubicacion} onCambio={(v) => cambiar('ubicacion', v)} sugerencias={ubicaciones} />
      </Campo>

      <div className={css.campo}>
        <div className={css.cabeceraCampo}>
          <label htmlFor="sinopsis">Sinopsis</label>
          <label className={css.botonPequeno}>
            <Icono nombre="camara" tamano={18} /> {leyendoSinopsis !== null ? `Leyendo… ${Math.round(leyendoSinopsis * 100)} %` : 'Leer con la cámara'}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              disabled={leyendoSinopsis !== null}
              onChange={(e) => {
                leerSinopsisDeFoto(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <textarea id="sinopsis" rows={d.sinopsis ? 8 : 3} value={d.sinopsis} onChange={(e) => cambiar('sinopsis', e.target.value)} placeholder="Foto a la contraportada o la solapa, o pégala aquí" />
        {avisoSinopsis && <small>{avisoSinopsis}</small>}
      </div>

      <details className={css.masDatos} open={!!(codigo || anioTxt || precioTxt || d.notas)}>
        <summary>Más datos: ISBN, año, idioma, precio, notas</summary>

        <Campo
          etiqueta="ISBN o código de barras"
          htmlFor="codigo"
          ayuda={
            clasificado
              ? clasificado.isbn
                ? `ISBN válido: ${formatearIsbn(clasificado.isbn)}`
                : 'No es un ISBN: se guardará como código de barras'
              : undefined
          }
        >
          <input id="codigo" inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </Campo>

        <div className={css.fila}>
          <Campo etiqueta="Año" htmlFor="anio" estrecho>
            <input id="anio" inputMode="numeric" value={anioTxt} onChange={(e) => setAnioTxt(e.target.value)} />
          </Campo>
          <Campo etiqueta="Idioma" htmlFor="idioma" crece>
            <Autocompletar id="idioma" valor={d.idioma} onCambio={(v) => cambiar('idioma', v)} sugerencias={idiomas.length ? idiomas : ['español', 'inglés', 'catalán', 'francés']} />
          </Campo>
        </div>

        <Campo etiqueta="Precio (€)" htmlFor="precio">
          <input id="precio" inputMode="decimal" value={precioTxt} onChange={(e) => setPrecioTxt(e.target.value)} />
        </Campo>

        <Campo etiqueta="Notas" htmlFor="notas">
          <textarea id="notas" value={d.notas} onChange={(e) => cambiar('notas', e.target.value)} />
        </Campo>
      </details>

      {error && <p className={css.error}>{error}</p>}

      {duplicados && (
        <div className={css.aviso} role="alert">
          <strong>Parece que ya lo tienes:</strong>
          <ul>
            {duplicados.map((dup) => (
              <li key={dup.id}>
                <Link to={`/ejemplar/${dup.id}`}>
                  {dup.titulo}
                  {dup.numero !== null && ` · nº ${dup.numero}`}
                  {dup.isbn && ` · ${formatearIsbn(dup.isbn)}`}
                </Link>
              </li>
            ))}
          </ul>
          <div className={css.fila}>
            <button type="button" className="boton" onClick={() => setDuplicados(null)}>
              Revisar
            </button>
            <button type="button" className="boton boton-principal" disabled={guardando} onClick={() => guardar(construirDatos(), otroRef.current)}>
              Guardar igualmente
            </button>
          </div>
        </div>
      )}

      <div className={css.acciones}>
        {!id && (
          <button type="submit" className="boton" disabled={guardando} onClick={() => (otroRef.current = true)}>
            Guardar y otro
          </button>
        )}
        <button type="submit" className="boton boton-principal" disabled={guardando} onClick={() => (otroRef.current = false)}>
          Guardar
        </button>
      </div>
    </form>
  )
}

function Campo({
  etiqueta,
  htmlFor,
  ayuda,
  crece,
  estrecho,
  children,
}: {
  etiqueta: string
  htmlFor?: string
  ayuda?: string
  crece?: boolean
  estrecho?: boolean
  children: ReactNode
}) {
  return (
    <div className={[css.campo, crece && css.crece, estrecho && css.estrecho].filter(Boolean).join(' ')}>
      <label htmlFor={htmlFor}>{etiqueta}</label>
      {children}
      {ayuda && <small>{ayuda}</small>}
    </div>
  )
}
