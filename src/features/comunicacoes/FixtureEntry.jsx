import App from '../../App'
import { initializePreview } from '../../services/local/database'
import { TribunalSimuladoFixture } from './TribunalSimuladoFixture'
import { communicationsFixture, fixtureProfiles, fixtureSeed, fixtureUser } from './fixture'
initializePreview(fixtureSeed())
const fixture={page:TribunalSimuladoFixture,user:fixtureUser,profiles:fixtureProfiles,service(op,entry,session){
 if(op==='list'){const v=communicationsFixture.view(session);return {...v,roles:[v.role]}}
 if(op==='triage')return communicationsFixture.triage(session,entry)
 if(op==='assign')return communicationsFixture.assign(session,entry)
 if(op==='return')return communicationsFixture.returnToQueue(session,entry)
 if(op==='receive')return communicationsFixture.receive(session,entry)
 throw Error('Operação indisponível.')
}}
export default function FixtureEntry(){return <App fixture={fixture}/>}
