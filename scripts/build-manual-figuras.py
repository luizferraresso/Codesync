"""Monta as figuras mobile do Manual do Usuário: até duas telas do celular lado a lado, com legenda de rótulo.
Entrada: docs/entrega-final/imagens/manual/mobile-*.png. Saída: fig-mobile-<nome>.png na mesma pasta."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
PASTA = Path(__file__).resolve().parents[1] / 'docs/entrega-final/imagens/manual'
FONTE = Path('C:/Windows/Fonts/arialbd.ttf')
PARES = {
    'acesso': ['login', 'recuperar-senha'], 'cadastro': ['cadastro', 'cadastro-validacao'],
    'perfil': ['perfil-cliente'], 'busca': ['inicio-cidades', 'hospedagem'],
    'reserva': ['reserva-formulario', 'minhas-reservas'], 'detalhe': ['detalhe-reserva', 'estorno-cliente'],
    'guias': ['guias', 'ocorrencias'], 'conta': ['editar-perfil', 'perfil-cliente'],
    'hotel-cadastro': ['hotel-cadastro', 'hotel-quartos'], 'hotel-agenda': ['hotel-reservas', 'perfil-hotel'],
    'guia-conta': ['guia-cadastro-conta', 'guia-ficha'], 'guia-agenda': ['guia-agenda', 'perfil-guia'],
    'favoritos': ['favoritos'], 'pagamento': ['reserva-pagar', 'reserva-pagamento'], 'cancelar': ['reserva-cancelar', 'estorno-formulario'],
    'guia-solicitar': ['guia-solicitar'], 'sac': ['sac'], 'guia-fotos': ['guia-fotos', 'guia-situacao'], 'guia-aceite': ['guia-aceite'],
    'hotel-fotos': ['hotel-fotos', 'hotel-enderecos'], 'hotel-logs': ['hotel-logs'],
    'codigo-senha': ['verificacao-codigo', 'nova-senha'], 'historico': ['historico-reserva'], 'sac-consultas': ['sac-consulta', 'sac-busca'],
    'admin-1': ['admin-perfil', 'admin-cadastros'], 'admin-2': ['admin-decisoes', 'admin-logs'],
}
RELACAO = {'verificacao-codigo': 'Código de segurança', 'nova-senha': 'Nova senha', 'historico-reserva': 'Histórico registrado', 'sac-consulta': 'SAC: minha reserva', 'sac-busca': 'SAC: busca por datas', 'favoritos': 'Favoritos', 'reserva-pagar': 'Pagar a reserva', 'reserva-pagamento': 'Reserva aguardando pagamento', 'reserva-cancelar': 'Cancelar reserva', 'estorno-formulario': 'Pedir estorno', 'guia-solicitar': 'Solicitar passeio', 'sac': 'SAC automático', 'guia-fotos': 'Fotos do guia', 'guia-situacao': 'Situação da aprovação', 'guia-aceite': 'Aceitar ou recusar', 'hotel-fotos': 'Fotos da hospedagem', 'hotel-enderecos': 'Endereço', 'hotel-logs': 'Logs do hotel', 'login': 'Login', 'cadastro': 'Criar conta', 'cadastro-validacao': 'Criar conta: validações',
    'recuperar-senha': 'Recuperar senha', 'perfil-cliente': 'Perfil', 'inicio-cidades': 'Início', 'hospedagem': 'Hospedagem', 'reserva-formulario': 'Reservar quarto',
    'minhas-reservas': 'Reservas', 'detalhe-reserva': 'Detalhe da reserva', 'estorno-cliente': 'Estorno', 'guias': 'Guias', 'ocorrencias': 'Ocorrências',
    'editar-perfil': 'Editar perfil', 'hotel-cadastro': 'Cadastro da hospedagem', 'hotel-quartos': 'Quartos', 'hotel-reservas': 'Reservas do hotel',
    'perfil-hotel': 'Perfil do gestor', 'guia-cadastro-conta': 'Cadastro de guia', 'guia-ficha': 'Ficha do guia', 'guia-agenda': 'Agenda do guia',
    'perfil-guia': 'Perfil do guia', 'admin-perfil': 'Perfil do administrador', 'admin-cadastros': 'Cadastros', 'admin-decisoes': 'Decisões e estornos', 'admin-logs': 'Logs de auditoria'}
fonte = ImageFont.truetype(str(FONTE), 30)
for nome, telas in PARES.items():
    imagens = [Image.open(PASTA / f'mobile-{t}.png').convert('RGB') for t in telas]
    largura = sum(i.width for i in imagens) + 40 * (len(imagens) + 1)
    altura = max(i.height for i in imagens) + 130
    folha = Image.new('RGB', (largura, altura), 'white'); d = ImageDraw.Draw(folha); x = 40
    for t, im in zip(telas, imagens):
        d.text((x, 30), RELACAO[t], font=fonte, fill='#5525AF')
        folha.paste(im, (x, 90)); d.rectangle((x - 1, 89, x + im.width, 90 + im.height), outline='#C9BFE3', width=2); x += im.width + 40
    folha.save(PASTA / f'fig-mobile-{nome}.png', optimize=True); print(nome, folha.size)

# Capturas reais do celular (aplicativo Android instalado no aparelho): pares lado a lado.
REAIS = {'inicio-pesquisa': [('inicio', 'Início'), ('pesquisa', 'Para onde?')],
         'hospedagem': [('hospedagens', 'Hospedagens da cidade'), ('hotel', 'Página da hospedagem')],
         'quartos-guias': [('quartos', 'Quartos'), ('guias', 'Guias locais')]}
for nome, telas in REAIS.items():
    imagens = [Image.open(PASTA / f'celular-{t}.png').convert('RGB') for t, _ in telas]
    folha = Image.new('RGB', (sum(i.width for i in imagens) + 40 * (len(imagens) + 1), max(i.height for i in imagens) + 120), 'white')
    d = ImageDraw.Draw(folha); x = 40
    for (t, rotulo), im in zip(telas, imagens):
        d.text((x, 28), rotulo, font=fonte, fill='#5525AF'); folha.paste(im, (x, 85))
        d.rectangle((x - 1, 84, x + im.width, 85 + im.height), outline='#C9BFE3', width=2); x += im.width + 40
    folha.save(PASTA / f'fig-celular-{nome}.png', optimize=True); print('celular', nome, folha.size)
