"""Inspect an extracted local WSDL/XSD bundle without contacting any network.
Structural report only: source/authenticity and official payload conformance require separate review.
Usage: python tests/mni/inspect-local-contract.py docs/mni simulation.wsdl
"""
import hashlib, json, sys
from pathlib import Path
from urllib.parse import urlparse, unquote
from lxml import etree

W = 'http://schemas.xmlsoap.org/wsdl/'
X = 'http://www.w3.org/2001/XMLSchema'
S = 'http://schemas.xmlsoap.org/wsdl/soap/'
NS = {'w': W, 'x': X, 's': S}
OPS = {'consultarAvisosPendentes', 'consultarTeorComunicacao', 'consultarProcesso', 'entregarManifestacaoProcessual'}
MAX_FILE = 8 * 1024 * 1024

def inspect(folder, wsdl_name):
    root = Path(folder).resolve(strict=True)
    if not root.is_dir():
        raise ValueError('Expected an extracted local directory')
    files = {}
    for p in root.rglob('*'):
        if p.suffix.lower() not in ('.wsdl', '.xsd') or not p.is_file():
            continue
        if not p.resolve().is_relative_to(root) or p.is_symlink() or p.stat().st_size > MAX_FILE or p.name in files:
            raise ValueError('Unsafe, duplicate or oversized contract file')
        content = p.read_bytes()
        if b'<!DOCTYPE' in content.upper() or b'<!ENTITY' in content.upper() or b'\x00' in content:
            raise ValueError('Only UTF-8 XML without DTD/entities is accepted')
        files[p.name] = (p, content)
    if len(files) > 80 or wsdl_name not in files or not wsdl_name.endswith('.wsdl'):
        raise ValueError('Missing WSDL or too many contract files')
    class Offline(etree.Resolver):
        def resolve(self, url, pubid, context):
            u = urlparse(url)
            name = Path(unquote(u.path)).name
            # Exact local basename only; NEVER follow remote import or arbitrary local paths.
            if name not in files:
                raise OSError('Contract dependency missing from local bundle')
            p, content = files[name]
            return self.resolve_string(content, context, base_url=p.as_uri())
    parser = etree.XMLParser(resolve_entities=False, load_dtd=False, no_network=True, huge_tree=False)
    parser.resolvers.add(Offline())
    docs = {}
    for name, (p, content) in files.items():
        docs[name] = etree.fromstring(content, parser, base_url=p.as_uri())
        if docs[name].getroottree().docinfo.doctype:
            raise ValueError('DTD prohibited')
    wsdl = docs[wsdl_name]
    if wsdl.tag != '{'+W+'}definitions':
        raise ValueError('WSDL 1.1 expected')
    schema_roots = [doc for doc in docs.values() if doc.tag == '{'+X+'}schema']
    schema_roots += wsdl.xpath('./w:types/x:schema', namespaces=NS)
    if not schema_roots:
        raise ValueError('Missing XSD')
    for schema in schema_roots:
        etree.XMLSchema(schema)
    if wsdl.xpath('./w:import', namespaces=NS):
        raise ValueError('Multi-WSDL imports require separate review')
    def qname(value, node):
        if not value:
            raise ValueError('Missing QName')
        prefix, sep, local = value.partition(':')
        if not sep:
            return (node.nsmap.get(None), prefix)
        if prefix not in node.nsmap:
            raise ValueError('Undeclared QName prefix')
        return (node.nsmap[prefix], local)
    elements = {(s.get('targetNamespace'), e.get('name')) for s in schema_roots for e in s.xpath('./x:element', namespaces=NS)}
    target = wsdl.get('targetNamespace')
    messages = {m.get('name'): m for m in wsdl.xpath('./w:message', namespaces=NS)}
    port_ops = wsdl.xpath('./w:portType/w:operation', namespaces=NS)
    if not OPS.issubset({o.get('name') for o in port_ops}):
        raise ValueError('Missing required operations')
    report = []
    for op in sorted(OPS):
        matches = [o for o in port_ops if o.get('name') == op]
        if len(matches) != 1:
            raise ValueError('Ambiguous operation')
        node = matches[0]
        shapes = {}
        for side in ('input', 'output'):
            sides = node.xpath('./w:'+side, namespaces=NS)
            if len(sides) != 1:
                raise ValueError('Missing or ambiguous message')
            msg_ns, msg = qname(sides[0].get('message'), sides[0])
            if msg_ns != target or msg not in messages:
                raise ValueError('Unknown WSDL message')
            parts = messages[msg].xpath('./w:part', namespaces=NS)
            if len(parts) != 1 or qname(parts[0].get('element'), parts[0]) not in elements:
                raise ValueError('Message does not reference a known global XSD element')
            shapes[side] = qname(parts[0].get('element'), parts[0])
        bindings = wsdl.xpath('./w:binding/w:operation[@name=$op]/s:operation', op=op, namespaces=NS)
        if not bindings or any(b.get('soapAction') is None for b in bindings):
            raise ValueError('Missing SOAP 1.1 binding')
        report.append({'operation': op, 'messages': shapes, 'soapActions': sorted({b.get('soapAction') for b in bindings})})
    return {'targetNamespace': target, 'originVerified': False, 'officialPayloadConformance': False,
            'files': {name: hashlib.sha256(content).hexdigest() for name, (_, content) in sorted(files.items())},
            'operations': report}

if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: inspect-local-contract.py BUNDLE_DIR WSDL_FILENAME')
    try:
        print(json.dumps(inspect(sys.argv[1], sys.argv[2]), ensure_ascii=False, indent=2))
    except (ValueError, OSError, etree.LxmlError):
        raise SystemExit('Local contract rejected: invalid or incomplete bundle; no network access attempted.')
