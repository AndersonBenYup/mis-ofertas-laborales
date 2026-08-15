import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { escucharInstalacion, registrarServiceWorker } from '@/lib/pwa'

// Antes de montar React: el navegador ofrece la instalación muy pronto y si
// nadie escucha ese evento, se pierde.
escucharInstalacion()
registrarServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
