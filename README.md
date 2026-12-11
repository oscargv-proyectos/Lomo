# EntreLomos

*Tu colección, en orden.*

App web personal para catalogar libros, manga, cómic y novela gráfica. Funciona en el navegador, pensada para el móvil, y guarda todo en local (IndexedDB con Dexie), sin backend.

## Arrancar

```bash
npm install
npm run dev     # http://localhost:5173
npm run movil   # HTTPS y accesible en la red local, para probar en el móvil (necesario para la cámara)
npm run build   # comprueba tipos y genera dist/
```

Con `npm run movil`, abre en el móvil la dirección `https://<ip-del-ordenador>:5173` que muestra la terminal. El certificado es autofirmado, así que hay que aceptar el aviso del navegador.

## Clave de Google Books (opcional)

La app funciona sin ella: los datos vienen de Open Library y la sinopsis se puede leer con la cámara. Con clave, Google Books aporta además la sinopsis automática. La clave va en Vercel, no en los móviles: si la pones, la aprovecha cualquiera que use tu dirección de la app.

Sin clave, Google Books suele responder 429 porque su cupo anónimo compartido se agota. Con una clave propia (gratuita, 1.000 consultas al día):

1. En https://console.cloud.google.com crea un proyecto, activa **Books API** y crea una **clave de API** (Credenciales → Crear credenciales → Clave de API). Restríngela a «Books API».
2. En Vercel: Settings → Environment Variables → `GOOGLE_BOOKS_API_KEY` = tu clave (Production y Preview).
3. Vuelve a desplegar (Deployments → Redeploy).

La clave solo la usa `api/proxy.ts` en el servidor; nunca llega al móvil.

## Búsqueda y proxy

La app consulta Open Library y Google Books directamente desde el navegador. Si una petición falla por CORS (sobre todo al descargar portadas), se reintenta por `api/proxy.ts`, una función de Vercel que solo reenvía a esos dominios y no guarda nada. En `npm run dev` ese proxy no existe; para probarlo en local usa `npx vercel dev`.

## Estructura

```
src/
  db/          tipos.ts (modelo), db.ts (Dexie y operaciones), normalizar.ts (textos e ISBN)
  servicios/   busqueda.ts, ocr.ts, compartir.ts, portadas.ts, copias.ts (exportar, importar y aviso)
  componentes/ piezas de interfaz comunes
  hooks/       hooks de React compartidos
  paginas/     catalogo, anadir, ejemplar, series, prestamos, ubicaciones, copias, estadisticas, mas
api/           proxy.ts (función de Vercel)
```

## Fases

1. ✅ Modelo de datos, formulario manual y catálogo (más exportación JSON mínima)
2. ✅ Búsqueda por ISBN o título (Open Library y Google Books), escáner de códigos de barras y sinopsis
3. ✅ Series (números que faltan), préstamos y ubicaciones
4. ✅ Estadísticas, copias de seguridad (exportar e importar) con aviso inteligente y PWA sin conexión
