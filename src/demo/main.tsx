// `npm run demo`: the app with sample data and no Supabase (see ./datos.ts).
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { App } from '../App'
import { auth, cuentas, deudas, facturas, movimientos, porVencer, tablero } from './datos'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App cliente={auth} fuente={tablero} movimientos={movimientos} facturas={facturas} cuentas={cuentas} porVencer={porVencer} deudas={deudas} />
  </StrictMode>,
)
