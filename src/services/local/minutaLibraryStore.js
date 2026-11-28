
import {libraryOperation} from './database.js'
import {canOpenRoute,canAccess} from '../../utils/mechanicAccess.js'
export function callLibrary(user,action,entry={}){
 if(!canOpenRoute(user,'/minutas')||action!=='list'&&!canAccess(user,'prazos',2))throw Error('Acesso à biblioteca não autorizado.')
 return libraryOperation(user,action,entry)
}
