import { Route, Routes } from 'react-router'
import { BarraNavegacion, Proximamente } from './componentes/componentes'
import Catalogo from './paginas/catalogo/Catalogo'
import Ficha from './paginas/ejemplar/Ficha'
import { EditarEjemplar } from './paginas/ejemplar/PaginasFormulario'
import Anadir from './paginas/anadir/Anadir'
import Mas from './paginas/mas/Mas'

export default function App() {
  return (
    <>
      <main>
        <Routes>
          <Route path="/" element={<Catalogo />} />
          <Route path="/anadir" element={<Anadir />} />
          <Route path="/ejemplar/:id" element={<Ficha />} />
          <Route path="/ejemplar/:id/editar" element={<EditarEjemplar />} />
          <Route path="/series" element={<Proximamente titulo="Series" fase={3} />} />
          <Route path="/prestamos" element={<Proximamente titulo="Préstamos" fase={3} />} />
          <Route path="/mas" element={<Mas />} />
          <Route path="*" element={<Catalogo />} />
        </Routes>
      </main>
      <BarraNavegacion />
    </>
  )
}
