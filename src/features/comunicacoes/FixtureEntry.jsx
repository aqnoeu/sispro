import App from '../../App'
import { initializePreview } from '../../services/local/database'
import { ComunicacoesPage } from './ComunicacoesPage'
import { fixtureSeed, fixtureUser } from './fixture'
initializePreview(fixtureSeed())
const fixture={page:ComunicacoesPage,user:fixtureUser}
export default function FixtureEntry(){return <App fixture={fixture}/>}
