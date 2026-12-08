import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { supabase } from './core/supabase'
import { fuenteDeSupabase, hogarEnCache } from './tablero/fuente'
import { fuenteDeMovimientosDeSupabase } from './movimientos/fuente'
import { fuenteDeFacturasDeSupabase } from './facturas/fuente'
import { fuenteDeCuentasDeSupabase } from './cuentas/fuente'
import { fuenteDePorVencerDeSupabase } from './porvencer/fuente'
import { fuenteDelPlanDeSupabase } from './deudas/fuente'

// Installable as an app (PWA): the worker only caches the site's own files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Without it the site works the same, only not offline.
    })
  })
}

const raiz = createRoot(document.getElementById('root')!)
const hogar = supabase ? hogarEnCache(supabase) : null

raiz.render(
  <StrictMode>
    {supabase ? (
      <App
        cliente={supabase.auth}
        fuente={fuenteDeSupabase(supabase, hogar!)}
        movimientos={fuenteDeMovimientosDeSupabase(supabase, hogar!)}
        facturas={fuenteDeFacturasDeSupabase(supabase, hogar!)}
        cuentas={fuenteDeCuentasDeSupabase(supabase, hogar!)}
        porVencer={fuenteDePorVencerDeSupabase(supabase, hogar!)}
        deudas={fuenteDelPlanDeSupabase(supabase, hogar!)}
      />
    ) : (
      <p className="cargando">
        Falta configurar la conexión: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
      </p>
    )}
  </StrictMode>,
)
