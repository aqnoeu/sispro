"""Validate synthetic WSDL message linkage and payloads with lxml XSD, offline."""
from pathlib import Path
import json, subprocess
from lxml import etree
root = Path(__file__).resolve().parents[2]
folder = root / 'docs' / 'mni'
parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False)
ns = {'w':'http://schemas.xmlsoap.org/wsdl/','x':'http://www.w3.org/2001/XMLSchema','s':'http://schemas.xmlsoap.org/wsdl/soap/'}
soap = 'http://schemas.xmlsoap.org/soap/envelope/'
target = 'urn:sispro:mni:simulado:2.2.2'
wsdl = etree.parse(str(folder/'simulation.wsdl'),parser)
xsd = etree.parse(str(folder/'simulation.xsd'),parser)
schema = etree.XMLSchema(xsd)
assert wsdl.getroot().get('targetNamespace') == xsd.getroot().get('targetNamespace') == target
assert wsdl.xpath('//x:import/@schemaLocation',namespaces=ns) == ['simulation.xsd']
assert wsdl.xpath('//s:address/@location',namespaces=ns) == ['urn:sispro:mni:simulado:TJES:1']
samples = json.loads(subprocess.check_output(['node','tests/mni/generate-samples.mjs'],cwd=root))
ops = [s['op'] for s in samples]
assert wsdl.xpath('//w:portType/w:operation/@name',namespaces=ns) == ops
assert wsdl.xpath('//w:binding/w:operation/@name',namespaces=ns) == ops
assert wsdl.xpath('//s:operation/@soapAction',namespaces=ns) == [target+'/'+op for op in ops]
for row in samples:
    op = row['op']
    for suffix,expected in [('Request',op),('Response',op+'Resposta')]:
        part = wsdl.xpath('//w:message[@name=$name]/w:part/@element',name=op+suffix,namespaces=ns)
        assert part == ['m:'+expected]
    for key in ['request','success','refused']:
        doc = etree.fromstring(row[key].encode(),parser)
        assert doc.tag == '{'+soap+'}Envelope'
        body = doc.find('{'+soap+'}Body')
        assert len(body)==1
        element = body[0]
        schema.assertValid(element)
        assert element.tag == '{'+target+'}'+(op if key=='request' else op+'Resposta')
    bad = etree.fromstring(row['request'].encode(),parser).find('{'+soap+'}Body')[0]
    bad.remove(bad[0])
    assert not schema.validate(bad)
print('MNI fixture WSDL/XSD: 4 operations, 12 valid payloads, 4 invalid rejected. No official contract validation claimed.')
