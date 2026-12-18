import { argv as processArgv } from 'node:process'
import { pathToFileURL } from 'node:url'
import { prepareRead222 } from '../../src/utils/mniReadClient222.mjs'
import { DATA, OPS, SERVICE, SOAP, TYPES } from '../../src/utils/mniContract222.mjs'

const [notices, , process] = OPS
// Fictitious data. The checksum is valid, but tribunal segment 0 is not a routing target.
const processNumber = '00000018020000000000'
const credentials = { idConsultante: 'FIXTURE-ONLY', senhaConsultante: 'FIXTURE & <NOT A CREDENTIAL>' }
const response = (op, fields, success = 'true') =>
  `<?xml version="1.0"?><s:Envelope xmlns:s="${SOAP}" xmlns:m="${SERVICE}" xmlns:t="${TYPES}" xmlns:d="${DATA}"><s:Body><m:${op}Resposta><t:sucesso>${success}</t:sucesso><t:mensagem>EXEMPLO FICTÍCIO</t:mensagem>${fields}</m:${op}Resposta></s:Body></s:Envelope>`
const person = '<d:pessoa numeroDocumentoPrincipal="00000000000000" nome="EXEMPLO FICTÍCIO" sexo="D" tipoPessoa="juridica"/>'
const header = tag => `<d:${tag} numero="${processNumber}" classeProcessual="1" codigoLocalidade="0" nivelSigilo="0"><d:polo polo="AT"><d:parte>${person}</d:parte></d:polo><d:assunto><d:codigoNacional>1</d:codigoNacional></d:assunto><d:orgaoJulgador codigoOrgao="0" nomeOrgao="UNIDADE FICTÍCIA" instancia="ORIG" codigoMunicipioIBGE="0"/></d:${tag}>`
const notice = id => `<t:aviso idAviso="${id}" tipoComunicacao="INT"><d:destinatario>${person}</d:destinatario>${header('processo')}<d:dataDisponibilizacao>20261211000100</d:dataDisponibilizacao></t:aviso>`
const casePayload = `<t:processo>${header('dadosBasicos')}<d:movimento dataHora="20261211000100"><d:movimentoNacional codigoNacional="1"/></d:movimento></t:processo>`

const requests = [
  { op: notices, label: 'avisos/requisição', ...prepareRead222(notices, credentials) },
  { op: process, label: 'processo/requisição', ...prepareRead222(process, credentials, { numeroProcesso: processNumber }) },
  { op: process, label: 'processo/documentos por ID', ...prepareRead222(process, credentials, { numeroProcesso: processNumber, movimentos: false, documentos: ['1001', '1002'] }) },
  { op: process, label: 'processo/atualização com referência', ...prepareRead222(process, credentials, { numeroProcesso: processNumber, movimentos: false, dataReferencia: '20261211000100', incluirDocumentos: true }) },
]
const replies = [
  { op: notices, label: 'avisos/lista vazia', body: response(notices, '') },
  { op: notices, label: 'avisos/dois avisos', body: response(notices, notice('200001010000001') + notice('200001010000002')) },
  { op: notices, label: 'avisos/recusa', body: response(notices, '', 'false') },
  { op: process, label: 'processo/cabeçalho e movimento', body: response(process, casePayload) },
  { op: process, label: 'processo/recusa', body: response(process, '', 'false') },
]
const invalid = [
  { op: notices, label: 'avisos/id inválido', body: response(notices, notice('invalid')) },
  { op: notices, label: 'avisos/sem data', body: response(notices, notice('200001010000001').replace(/<d:dataDisponibilizacao>.*?<\/d:dataDisponibilizacao>/, '')) },
  { op: notices, label: 'avisos/namespace errado', body: response(notices, notice('200001010000001').replace(/t:aviso/g, 'd:aviso')) },
  { op: process, label: 'processo/sem órgão', body: response(process, casePayload.replace(/<d:orgaoJulgador[^>]+\/>/, '')) },
]
export const readSamples = { requests, replies, invalid }
if (processIsMain()) console.log(JSON.stringify(readSamples))
function processIsMain() { return processArgv[1] && pathToFileURL(processArgv[1]).href === import.meta.url }
