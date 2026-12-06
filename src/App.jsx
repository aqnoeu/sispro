import { HashRouter } from 'react-router-dom'
import { AppRouter } from './app/AppRouter'
import { AuthProvider } from './contexts/AuthContext'

function App({fixture}) {
  return (
    <HashRouter>
      <AuthProvider fixture={fixture}>
        <AppRouter />
      </AuthProvider>
    </HashRouter>
  )
}

export default App
