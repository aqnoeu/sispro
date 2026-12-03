import {productivityFixture as applyCommand} from './productivity-fixture.mjs'
const fail=status=>Object.assign(new Error('Operação indisponível.'),{status})
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x)

export function createProductivityService({resolveContext,bookStore,readAuthorizedWorkspace}) {
 if(typeof resolveContext!=='function'||typeof readAuthorizedWorkspace!=='function'||
    !['read','compareAndSwap','institutionReport'].every(fn=>typeof bookStore?.[fn]==='function'))throw fail(503)
 async function authorize(){
  const context=await resolveContext()
  if(!uuid(context?.uid)||!uuid(context?.institutionId)||context.cabinetId!==null&&!uuid(context.cabinetId)||
     !Number.isInteger(context.level)||context.level<1||context.level>3||
     typeof context.institutionReports!=='boolean'||!(typeof context.scopeVersion==='string'&&context.scopeVersion))throw fail(403)
  return context
 }
 async function verify(before){
  const after=await authorize()
  if(after.uid!==before.uid||after.institutionId!==before.institutionId||after.cabinetId!==before.cabinetId||
     after.scopeVersion!==before.scopeVersion||after.level!==before.level||after.institutionReports!==before.institutionReports)throw fail(409)
 }
 const keyFor=({institutionId,cabinetId})=>{
  if(!cabinetId)throw fail(403)
  return {institutionId,cabinetId}
 }
 async function execute(input){
  const context=await authorize()
  const scope=keyFor(context)
  const {scopeVersion,...command}=input??{}
  if(scopeVersion!==context.scopeVersion)throw fail(409)
  const current=await bookStore.read(scope)
  const workspace=['suggest','capture'].includes(command.action)?await readAuthorizedWorkspace(context):undefined
  const output=applyCommand(current,command,workspace,context.level)
  await verify(context)
  if(output.write && !await bookStore.compareAndSwap(scope,current?.revision??'0',output.write))throw fail(409)
  return output.view
 }
 async function consolidated(month){
  const context=await authorize()
  if(!context.institutionReports)throw fail(403)
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month)))throw fail(400)
  const totals=await bookStore.institutionReport(context.institutionId,month)
  await verify(context)
  if(!Number.isSafeInteger(totals?.judicial)||totals.judicial<0||
     !Number.isSafeInteger(totals?.extrajudicial)||totals.extrajudicial<0||
     !Number.isSafeInteger(totals.judicial+totals.extrajudicial))throw fail(503)
  // Never forward raw archive contents or caller-selected cabinet IDs to leadership.
  return {judicial:totals.judicial,extrajudicial:totals.extrajudicial,total:totals.judicial+totals.extrajudicial}
 }
 return Object.freeze({execute,consolidated})
}
