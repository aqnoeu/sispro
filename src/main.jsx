import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

const root=createRoot(document.getElementById('root'))
const render=element=>root.render(<StrictMode>{element}</StrictMode>)
if(import.meta.env.MODE==='communications-fixture'){
  if(['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname)) import('./features/comunicacoes/FixtureEntry').then(({default:FixtureEntry})=>render(<FixtureEntry/>))
  else render(<main>A demonstração local não está disponível neste endereço.</main>)
}else render(<App/>)
