import {OPS,request222,response222,soapAction} from '../../src/utils/mniContract222.mjs'
export const rows=()=>OPS.map(op=>({op,action:soapAction(op),request:request222(op),success:response222(op),refused:response222(op,false)}))
if(process.argv[1]?.endsWith('generate-222-samples.mjs'))process.stdout.write(JSON.stringify(rows()))
