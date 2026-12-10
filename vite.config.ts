import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Modos:
// - `npm run movil`: HTTPS y accesible en la red local (necesario para la cámara en el móvil).
// - `npm run artefacto`: un único HTML autocontenido para probar la app desde Claude.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'movil' ? [basicSsl()] : []), ...(mode === 'artefacto' ? [viteSingleFile()] : [])],
  build: mode === 'artefacto' ? { outDir: 'dist-artefacto' } : undefined,
}))
