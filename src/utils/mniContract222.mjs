export const SOAP='http://schemas.xmlsoap.org/soap/envelope/'
export const SERVICE='http://www.cnj.jus.br/servico-intercomunicacao-2.2.2/'
export const TYPES='http://www.cnj.jus.br/tipos-servico-intercomunicacao-2.2.2'
export const DATA='http://www.cnj.jus.br/intercomunicacao-2.2.2'
export const OPS=Object.freeze(['consultarAvisosPendentes','consultarTeorComunicacao','consultarProcesso','entregarManifestacaoProcessual'])
const cnj='00000000000000000000',date='20000101000000',receipt='SIMULADO-SEM-VALOR',base64='RklDVElDSU8='
const tag=(name,value)=>'<t:'+name+'>'+value+'</t:'+name+'>'
const envelope=(name,body)=>'<s:Envelope xmlns:s="'+SOAP+'" xmlns:m="'+SERVICE+'" xmlns:t="'+TYPES+'" xmlns:d="'+DATA+'" xmlns:cda="http://www.cnj.jus.br/mni/cda"><s:Body><m:'+name+'>'+body+'</m:'+name+'></s:Body></s:Envelope>'
export function soapAction(op){if(!OPS.includes(op))throw Error('Operação inválida.');return SERVICE+op}
export function request222(op){
 soapAction(op)
 const creds=tag('idConsultante','FIXTURE-ONLY')+tag('senhaConsultante','FIXTURE-NOT-A-CREDENTIAL')
 let body=creds
 if(op===OPS[1])body+=tag('identificadorAviso','200001010000000')
 if(op===OPS[2])body+=tag('numeroProcesso',cnj)+tag('movimentos','true')+tag('incluirCabecalho','true')
 if(op===OPS[3])body=tag('idManifestante','FIXTURE-ONLY')+tag('senhaManifestante','FIXTURE-NOT-A-CREDENTIAL')+tag('numeroProcesso',cnj)+'<t:documento tipoDocumento="CDA" mimetype="text/plain"><d:conteudo>'+base64+'</d:conteudo><cda:tipoDividaAtiva><cda:certidao><cda:devedorPrincipal inscricaoMF="FIXTURE"/><cda:valor valor="0" dataApuracao="2000-01-01" rubrica="PRINCIPAL" tipoValor="ORIGINARIO"/></cda:certidao></cda:tipoDividaAtiva></t:documento>'+tag('dataEnvio',date)
 return envelope(op,body)
}
export function response222(op,ok=true){
 soapAction(op)
 let body=tag('sucesso',ok?'true':'false')+tag('mensagem',ok?'SIMULADO':'RECUSADO')
 if(op===OPS[3])body+=tag('protocoloRecebimento',receipt)+tag('dataOperacao',date)+(ok?tag('recibo',base64):'')
 return envelope(op+'Resposta',body)
}
