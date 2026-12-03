"""Valida somente a especificacao P0. Nao chama API nem conecta a banco."""
import argparse
import copy
import json
import sys
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--tools-path', type=Path)
args = parser.parse_args()
if args.tools_path:
    sys.path.insert(0, str(args.tools_path.resolve()))

from openapi_spec_validator import validate_spec
from openapi_schema_validator import OAS30Validator

spec = json.loads(Path(__file__).with_name('contratos.openapi.json').read_text(encoding='utf8'))
validate_spec(spec)
schemas = spec['components']['schemas']

def expand(value):
    if isinstance(value, list):
        return [expand(item) for item in value]
    if not isinstance(value, dict):
        return value
    if '$ref' in value:
        return expand(schemas[value['$ref'].rsplit('/', 1)[1]])
    return {key: expand(item) for key, item in value.items()}

checks = 0

def check(schema, data, valid):
    global checks
    validator = OAS30Validator(expand(schemas[schema]), format_checker=OAS30Validator.FORMAT_CHECKER)
    assert validator.is_valid(data) == valid, 'Contrato inesperado: ' + schema
    checks += 1

for name in ['GuideForSubmission', 'HotelForSubmission', 'AddressForSubmission', 'RoomForSubmission']:
    check(name, schemas[name]['example'], True)

hotel = copy.deepcopy(schemas['HotelForSubmission']['example'])
del hotel['nome']
check('HotelForSubmission', hotel, False)
check('GuideDraft', {'nome': 'Exemplo', 'id_usuario': '999'}, False)
check('GuideDraft', {'nome': 'Exemplo', 'status_aprovacao': 'APROVADO'}, False)
check('HotelDraft', {'nome': 'Exemplo', 'tipo_usuario': 'ADMIN'}, False)
check('Id', '../1', False)
check('Price', -1, False)
check('Price', 1.001, False)
room = copy.deepcopy(schemas['RoomForSubmission']['example'])
room['capacidade'] = 0
check('RoomForSubmission', room, False)
address = copy.deepcopy(schemas['AddressForSubmission']['example'])
address['estado'] = 'XX'
check('AddressForSubmission', address, False)
check('ForgotPasswordRequest', {'email': 'teste@example.org'}, True)
check('ForgotPasswordRequest', {'email': 'teste@example.org', 'cpf': 'NAO_ENVIAR'}, False)
check('PhotoPatch', {'versao_esperada': 1, 'ordem': 10}, False)
check('PhotoPatch', {'versao_esperada': 1, 'url': 'https://example.org/foto'}, False)
check('PhotoPatch', {'versao_esperada': 0, 'principal': True}, False)
check('ResetPasswordRequest', {'token': 'curto', 'nova': 'ExemploSomenteTeste42', 'confirmacao': 'ExemploSomenteTeste42'}, False)
check('RoomImmediatePatch', {'versao_esperada': 1, 'nome': 'Mudanca editorial indevida'}, False)
check('HideContacts', {'versao_esperada': 1, 'publicar_email': True}, False)
check('GuideData', {'nome': 'Exemplo', 'valor_diaria': '180.00'}, True)
check('GuideData', {'nome': 'Exemplo', 'valor_diaria': 180}, False)
check('RoomData', {'nome': 'Exemplo', 'valor_diaria': '250.00'}, True)
check('RoomForSubmission', {**schemas['RoomForSubmission']['example'], 'valor_diaria': '250.00'}, False)

print('OpenAPI 3.0.3 valido; %d casos de contrato aprovados.' % checks)
print('Nao valida regras de negocio futuras, bytes UTF-8, permissoes executadas ou entrega de email.')
