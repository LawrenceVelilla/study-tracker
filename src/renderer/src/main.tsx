// Must be first. The CSP blocks the plugin's inline dev script; this is the same code as a module, and empty in a build.
import '@vitejs/plugin-react/preamble'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)
