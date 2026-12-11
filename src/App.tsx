import { Route, Routes } from 'react-router'
import { BarraNavegacion } from './componentes/componentes'
import Catalogo from './paginas/catalogo/Catalogo'
import Ficha from './paginas/ejemplar/Ficha'
import { EditarEjemplar } from './paginas/ejemplar/PaginasFormulario'
import Anadir from './paginas/anadir/Anadir'
import Compartir from './paginas/anadir/Compartir'
import Mas from './paginas/mas/Mas'
import ListaSeries from './paginas/series/ListaSeries'
import DetalleSerie from './paginas/series/DetalleSerie'
import Prestamos from './paginas/prestamos/Prestamos'
import Ubicaciones from './paginas/ubicaciones/Ubicaciones'
import Copias from './paginas/copias/Copias'
import Estadisticas from './paginas/estadisticas/Estadisticas'

export default function App() {
  return (
    <>
      <main>
        <Routes>
          <Route path="/" element={<Catalogo />} />
          <Route path="/anadir" element={<Anadir />} />
          <Route path="/compartir" element={<Compartir />} />
          <Route path="/ejemplar/:id" element={<Ficha />} />
          <Route path="/ejemplar/:id/editar" element={<EditarEjemplar />} />
          <Route path="/series" element={<ListaSeries />} />
          <Route path="/series/:id" element={<DetalleSerie />} />
          <Route path="/prestamos" element={<Prestamos />} />
          <Route path="/ubicaciones" element={<Ubicaciones />} />
          <Route path="/copias" element={<Copias />} />
          <Route path="/estadisticas" element={<Estadisticas />} />
          <Route path="/mas" element={<Mas />} />
          <Route path="*" element={<Catalogo />} />
        </Routes>
      </main>
      <BarraNavegacion />
    </>
  )
}
