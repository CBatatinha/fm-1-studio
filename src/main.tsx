import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import './style.css'

createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD) registerSW({ immediate: true })
