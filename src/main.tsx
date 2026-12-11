import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router'
import { pedirPersistencia } from './db/db'
import App from './App'
// Registra el contador de cambios para el aviso de copia
import './servicios/copias'
import './index.css'

// En la vista de prueba dentro de Claude no se puede usar la URL para navegar
const Router = import.meta.env.MODE === 'artefacto' ? MemoryRouter : BrowserRouter

// Pide que el navegador no borre la base de datos local
pedirPersistencia()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <App />
    </Router>
  </StrictMode>,
)
