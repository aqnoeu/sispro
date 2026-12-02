from pathlib import Path
from tempfile import TemporaryDirectory
import importlib.util
from shutil import copy
from lxml import etree
path = Path(__file__).resolve().with_name('inspect-local-contract.py')
spec = importlib.util.spec_from_file_location('inspect_contract', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
root = path.parents[2] / 'docs' / 'mni'
report = module.inspect(root, 'simulation.wsdl')
assert len(report['operations']) == 4 and len(report['files']) == 2
assert not report['originVerified'] and not report['officialPayloadConformance']
with TemporaryDirectory() as d:
    dest = Path(d)
    copy(root/'simulation.wsdl', dest/'simulation.wsdl')
    try:
        module.inspect(dest, 'simulation.wsdl')
        raise AssertionError('Missing local dependency accepted')
    except (ValueError, OSError, etree.LxmlError):
        pass
    copy(root/'simulation.xsd', dest/'simulation.xsd')
    f = dest/'simulation.xsd'
    f.write_text('<!DOCTYPE x SYSTEM "https://example.invalid/external"><x/>')
    try:
        module.inspect(dest,'simulation.wsdl')
        raise AssertionError('DTD accepted')
    except ValueError:
        pass
print('Local bundle inspector: valid fixture, absent dependency and DTD tested; origin remains unverified.')
