import {OPERATIONS,configuration,requestXML,responseXML} from '../../src/utils/mniSimulation.mjs'
const config=configuration('TJES','1')
console.log(JSON.stringify(OPERATIONS.map(op=>({op,request:requestXML(op,config),success:responseXML(op),refused:responseXML(op,'refused')}))))
