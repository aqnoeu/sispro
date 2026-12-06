import App from '../../App'
import { initializePreview } from '../../services/local/database'
import { ComunicacoesPage } from './ComunicacoesPage'
import { communicationsFixture, fixtureProfiles, fixtureSeed, fixtureUser } from './fixture'
initializePreview(fixtureSeed())
const fixture={page:ComunicacoesPage,user:fixtureUser,profiles:fixtureProfiles,service(op,entry,session){
 if(op==='list'){const v=communicationsFixture.view(session);return {...v,roles:[v.role]}}
 if(op==='assign')return communicationsFixture.assign(session,entry)
 if(op==='return')return communicationsFixture.returnToQueue(session,entry)
 if(op==='receive')return communicationsFixture.receive(session,entry)
 throw Error('Operação indisponível.')
}}
export default function FixtureEntry(){return <App fixture={fixture}/>}
