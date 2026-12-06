"""Exportação local de intimações fictícias; não envia nem dá ciência."""
import argparse
from datetime import datetime
import getpass
from http.client import HTTPConnection
import json
import os
import re
import sys
from pathlib import Path
from uuid import UUID

FORMAT = 'sispro-tribunal-simulado/v1'
HOST = '127.0.0.1'
MAX_SIZE = 4 * 1024 * 1024
MAX_ITEMS = 1000
CNJ = re.compile(r'(?:\d{20}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})', re.ASCII)


def read_json(port, route, key=None):
    if route not in {'/api/health', '/api/intimacoes'}:
        raise ValueError('Rota fora do contrato do piloto.')
    connection = HTTPConnection(HOST, port, timeout=8)
    headers = {'Accept': 'application/json'}
    if key is not None:
        if not isinstance(key, str) or not re.fullmatch(r'[!-~]{20,256}', key):
            raise ValueError('Informe a chave de consumidor no console.')
        headers['Authorization'] = 'Bearer ' + key
    try:
        connection.request('GET', route, headers=headers)
        response = connection.getresponse()
        if response.status != 200:
            # Não é seguido redirecionamento; não imprime o corpo da resposta.
            raise ValueError(f'O Tribunal Simulado não confirmou a consulta (HTTP {response.status}).')
        if response.getheader('Content-Type', '').split(';')[0].lower() != 'application/json':
            raise ValueError('A resposta não é JSON.')
        body = response.read(MAX_SIZE + 1)
        if len(body) > MAX_SIZE:
            raise ValueError('A lista excede 4 MiB. Reduza a base de teste.')
        return json.loads(body)
    finally:
        connection.close()


def normalize_cn(v):
    if not isinstance(v, str) or not CNJ.fullmatch(v):
        raise ValueError('Um processo retornado não está no formato CNJ.')
    n = re.sub(r'\D', '', v)
    return f'{n[:7]}-{n[7:9]}.{n[9:13]}.{n[13]}.{n[14:16]}.{n[16:]}'


def collect(port, key):
    health = read_json(port, '/api/health')
    if not isinstance(health, dict) or health.get('sandbox') is not True:
        raise ValueError('O serviço local não está identificado como tribunal simulado.')
    version = health.get('version')
    if not isinstance(version, str) or not re.fullmatch(r'\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.]+)?',version):
        raise ValueError('Versão inválida para o Tribunal Simulado.')
    items = read_json(port, '/api/intimacoes', key)
    if not isinstance(items, list) or len(items) > MAX_ITEMS:
        raise ValueError('Lista de intimações inválida ou grande demais para o piloto.')
    notices = {}
    for entry in items:
        if not isinstance(entry, dict) or 'ciencia' not in entry or entry['ciencia'] is not None:
            raise ValueError('A resposta inclui um registro que não é uma intimação pendente.')
        ref = str(UUID(entry['id']))
        process = normalize_cn(entry.get('numero'))
        typ, subject = entry.get('tipo'), entry.get('teor')
        if (not isinstance(typ, str) or not typ.strip() or len(typ) > 100 or
                not isinstance(subject, str) or not subject.strip() or len(subject) > 10000):
            raise ValueError('O tipo ou o teor retornado é incompatível com o piloto.')
        created = datetime.fromisoformat(entry['criado'])
        if created.tzinfo is None:
            raise ValueError('A data de emissão não informa fuso horário.')
        notice = {
            'source': 'tribunal-simulado', 'reference': ref, 'process': process,
            'type': typ.strip(), 'subject': ' '.join(subject.split())[:300],
            'issuedAt': created.isoformat(), 'due': None,
        }
        if ref in notices and notices[ref] != notice:
            raise ValueError('O Tribunal retornou a mesma referência com dados diferentes.')
        notices[ref] = notice
    return {'schema': FORMAT, 'sandbox': True, 'version': version, 'items': list(notices.values())}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--porta', type=int, default=8766, help='Porta da API local de consumidor (padrão: 8766).')
    cli.add_argument('--saida', type=Path, default=Path('intimacoes-ficticias.json'))
    args = cli.parse_args()
    if not 1 <= args.porta <= 65535:
        cli.error('A porta deve ficar entre 1 e 65535.')
    if not sys.stdin.isatty():
        cli.error('Abra um terminal interativo; não informe a chave em uma linha de comando.')
    print('Use somente uma base fictícia. Esta consulta não registra ciência.')
    key = getpass.getpass('Chave de consumidor do Tribunal Simulado: ').strip()
    try:
        payload = collect(args.porta, key)
        # Cria um novo arquivo, sem sobrescrita. A chave nunca é gravada.
        fd = os.open(args.saida, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as out:
            json.dump(payload, out, ensure_ascii=False, indent=2)
            out.write('\n')
        print(f"{len(payload['items'])} intimação(ões) fictícia(s) exportada(s). Nenhuma ciência registrada.")
    except (ValueError, TypeError, KeyError, OSError) as exc:
        print(f'Exportação não concluída: {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
