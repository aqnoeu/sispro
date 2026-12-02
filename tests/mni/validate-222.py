"""Revalidate original XML contracts locally, with no network and no JAR execution.
Extract only the four XML files from the user-supplied package to a private directory.
python tests/mni/validate-222.py EXTRACTED_DIR
"""
import hashlib, importlib.util, json, subprocess, sys
from pathlib import Path
from lxml import etree
here=Path(__file__).resolve().parent
root=here.parents[1]
manifest=json.loads((root/'docs/mni/contract-222-evidence.json').read_text())
folder=Path(sys.argv[1]).resolve(strict=True)
spec=importlib.util.spec_from_file_location('inspector',here/'inspect-local-contract.py')
inspector=importlib.util.module_from_spec(spec);spec.loader.exec_module(inspector)
wsdl_name='servico-intercomunicacao-2.2.2.wsdl'
report=inspector.inspect(folder,wsdl_name)
assert report['files']==manifest['files'], 'Original package fingerprint mismatch'
files={name:(folder/name).read_bytes() for name in manifest['files']}
class Offline(etree.Resolver):
    def resolve(self,url,pubid,context):
        name=Path(url).name
        if name not in files:
            raise OSError('Missing local dependency')
        return self.resolve_string(files[name],context,base_url=(folder/name).as_uri())
parser=etree.XMLParser(resolve_entities=False,load_dtd=False,no_network=True,huge_tree=False)
parser.resolvers.add(Offline())
wsdl=etree.fromstring(files[wsdl_name],parser,base_url=(folder/wsdl_name).as_uri())
schema=etree.XMLSchema(wsdl.xpath('./w:types/x:schema',namespaces={'w':'http://schemas.xmlsoap.org/wsdl/','x':'http://www.w3.org/2001/XMLSchema'})[0])
raw=subprocess.check_output(['node',str(here/'generate-222-samples.mjs')],cwd=root)
assert hashlib.sha256(raw).hexdigest()==manifest['samplesSha256']
rows=json.loads(raw)
soap='http://schemas.xmlsoap.org/soap/envelope/'
service=report['targetNamespace']
actions={o['operation']:o['soapActions'] for o in report['operations']}
valid=invalid=0
for row in rows:
    assert row['action'] in actions[row['op']]
    for key in ('request','success','refused'):
        body=etree.fromstring(row[key].encode(),parser).find('{'+soap+'}Body')
        assert len(body)==1
        node=body[0]
        assert node.tag=='{'+service+'}'+row['op']+('' if key=='request' else 'Resposta')
        schema.assertValid(node);valid+=1
        node.tag='{urn:invalid}'+row['op']
        assert not schema.validate(node);invalid+=1
    if row['op']=='entregarManifestacaoProcessual':
        node=etree.fromstring(row['request'].encode(),parser).find('{'+soap+'}Body')[0]
        doc=node.find('{http://www.cnj.jus.br/tipos-servico-intercomunicacao-2.2.2}documento')
        doc.remove(doc.find('{http://www.cnj.jus.br/mni/cda}tipoDividaAtiva'))
        doc.set('tipoDocumento','MANIFESTACAO')
        assert not schema.validate(node), 'Generic document without extension unexpectedly accepted'
assert valid==manifest['validPayloads'] and invalid==manifest['rejectedWrongNamespace']
print(f'Original XML: {valid} valid; {invalid} wrong namespace rejected; generic document without extension rejected. No live homologation.')
