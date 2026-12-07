# Comunicações: validação local

## Fila de triagem Web (1.21.0)
A entrada de novas intimações e as devoluções ficam na fila em Comunicações. A aba do menu principal e a análise isolada foram retiradas. Distribuidores veem a fila sob sua responsabilidade; o Procurador-Geral titular pode ver a fila da própria instituição. Assessor do gabinete, outro vínculo institucional ou grant legado de distribuição não dão acesso à triagem. As comunicações atribuídas continuam na seção Minhas.

A classe processual, quando informada no cadastro, aparece no cartão e no encaminhamento, com filtro na fila. Quando identificável, a classe da capa do PDF aparece para conferência, sem substituir a classe cadastrada. A triagem usa as peças assinadas encontradas no PDF local, com contagem por procurador; a sugestão não é atribuição nem seleção automática. O destinatário é escolhido e confirmado manualmente. O PDF e as contagens não são enviados. Não habilita recebimento nem protocolo real em tribunal; o cadastro manual continua disponível.

A rota e o menu estão disponíveis exclusivamente na execução com `--mode communications-fixture` em loopback. Os builds web, preview, Lab e Windows não incluem nem ativam os perfis de teste. Não há chave, tabela, requisição ao Supabase, calendário de feriados presumido, chamada ao tribunal ou protocolo nesta entrega.

## Reproduzir
1. Na branch de trabalho, instale as dependências do repositório. Rode `npm run build -- --mode communications-fixture`, depois `npx vite preview --host 127.0.0.1 --port 4186`. A sincronização prévia do STJ é compartilhada pelo build e não lê autos.
2. Em `http://127.0.0.1:4186/#/comunicacoes`, o perfil fictício de distribuidor inicia vendo apenas Novas e Devolvidas. Nas duas abas se escolhe a pessoa e se confirma o mesmo encaminhamento.
3. Alterne entre as duas caixas pessoais; a consulta da PGM que atua como a Dra. Ana vê apenas o que seria da própria Ana. Redistribuir exige motivo ou sugestão e devolve sem destino; o distribuidor escolhe o próximo procurador. O histórico fica com a comunicação.
4. Receber confirma o vínculo com Minutas. Um prazo existente do mesmo titular é reutilizado sem alteração; quando não existe, o vencimento informado é copiado literalmente. Sem vencimento não se inventa data; se o prazo existente pertence a outra pessoa, a ação não grava. O botão é interno e não representa a ciência no tribunal.
5. `node --test tests/comunicacoes.test.mjs` valida fronteiras, histórico, corrida entre dois cliques e falha de vínculo. `npx vite build --mode communications-fixture --outDir dist-communications` seguido de `npx playwright test tests/browser/comunicacoes.spec.cjs --workers=1` exercita as telas; o próprio teste inicia e encerra seu servidor local na porta 4186 (encerre um preview manual antes de executá-lo). Os dados reiniciam com recarga completa da página.

## Integração candidata com Supabase (não aplicada)
A migration revisável em `docs/sql/comunicacoes.sql` traz armazenamento privado com RLS, autorização e revogação por instituição e usuário, e RPC única com lista, encaminhamento, devolução e recebimento. Controles ficam desligados por padrão: requerem revisão, aplicação autorizada em ambiente apropriado, habilitação explícita da instituição e do membro ativo, além do build Web com `VITE_COMMUNICATIONS_ENABLED=true`. Não executar em produção sem validação de compatibilidade, aceite e aprovação de aplicação. Nenhum papel é inferido do seu nome nem enviado pelo navegador. A consulta de PGM que usa o próprio login vê apenas as atribuições desse UID. Subperfil fictício CEO/PGM não acessa RPC.

Recebimento exige processo já existente e do destinatário no seu workspace autorizado. Não cria/clona processo nem lê autos de outra instituição. Dentro da mesma transação, bloqueia a comunicação, aplica a revisão otimista da RPC original de workspace, cria um prazo estável por ID de comunicação ou reutiliza o prazo explicitamente vinculado do mesmo titular e processo, e só então registra histórico e status. Não altera data existente. Não considera comunicações distintas como duplicatas apenas por coincidência de processo e data. Sem data e sem prazo vinculado, não grava. Redistribuição preserva o distribuidor original e não aceita destino na operação de devolução.

### Cadastro manual de comunicações
O distribuidor habilitado informa a instituição (automática quando única), a origem (Ofício, Comunicação interna ou Documento recebido), a referência completa do documento (com unidade emissora quando houver), o número exato do processo, o tipo, o assunto e o vencimento informado, sem cálculo ou preenchimento presumido. Identidade e autoria vêm da sessão e do cadastro existente, sem digitação de nome, cargo ou OAB. Sem destinatário inicial: o item nasce em Novas, na fila do próprio distribuidor, e segue o encaminhamento normal. Reenvio idêntico reutiliza o cadastro; referência já usada na mesma instituição/origem nunca sobrescreve o original. Não é acesso ao PJe nem ciência judicial.

O cadastro não cria processos, prazos ou autos. A existência do processo é conferida no workspace autorizado do procurador no recebimento. Usar número exatamente como cadastrado; se faltar processo vinculado, o recebimento não grava até regularização. Nenhuma consulta a PJe, e-mail ou MNI. A integração do Tribunal Simulado permanece fictícia e separada desta RPC; ausência de vencimento no simulador nunca é preenchida automaticamente.

### Piloto local com Tribunal Simulado
Use apenas a API de consumidor do Tribunal Simulado com base fictícia. No computador em que ele está executando e com a API local ativa, rode `python3 scripts/tribunal_simulado_export.py --porta 8766 --saida intimacoes-ficticias.json` em terminal interativo. Informe sua chave local no prompt sem eco. O script consulta somente `GET /api/health` e `GET /api/intimacoes` em 127.0.0.1, exige marcador de sandbox, não segue redirecionamentos, não envia mutações ou ciência e não exporta a chave. O arquivo é novo, não sobrescreve saída existente, e deve conter apenas base fictícia.

No modo `communications-fixture` em loopback, use o perfil Distribuidor, escolha o JSON, clique em Conferir arquivo, informe um vencimento de teste antes de adicionar se quiser validar o fluxo até Minutas, e confirme em Adicionar à fila de teste. Pode testar diretamente com `tests/fixtures/tribunal-simulado-intimacoes.json`. Sem data, o item aparece para triagem, mas não se cria prazo; o piloto não calcula vencimentos. Reimportar o mesmo ID não duplica nem sobrescreve a primeira entrada; para retestar data, reinicie a sessão fictícia. O processo de exemplo já existe na fixture; para outro número, cadastre o processo fictício em Processos antes do recebimento. Dados em memória, sem acesso ao Supabase ou a tribunal real. Esta importação não aparece no build Web, Windows, Lab ou Pages.

### Teste isolado
`tests/sql/comunicacoes-fixture.sql` e `tests/sql/comunicacoes-regression.sql` usam só registros fictícios e rollback. Executar PostgreSQL descartável no GitHub Actions ou PostgreSQL local, aplicando em sequência a fixture profissional, a fixture de comunicações, `docs/sql/granular-workspace.sql`, a migration candidata e a regressão. Não apontar esse comando a um projeto Supabase.

### Conferir atuação antes de encaminhar

Em **Comunicações → Novas/Devolvidas → Encaminhar**, o distribuidor pode selecionar
um PDF local e confirmar que pertence ao processo indicado na comunicação. O PDF
e o texto não saem do navegador. Número identificado em capa e incompatível
com a comunicação bloqueia a análise. O RPC de triagem consulta somente nome e
OAB/UF dos destinatários ativos da instituição, desde que o solicitante seja o
distribuidor responsável pela comunicação e que a revisão esteja atual. Usa o
cadastro profissional da associação institucional atual (etapa 3); não consulta
cofre, credenciais, tribunal nem perfil de outra instituição. O SQL candidato
depende de `docs/sql/professional-profile.sql` já instalado no banco isolado.

A contagem é de peças distintas com identidade conferida, não de páginas nem
de todos os andamentos processuais. O distribuidor pode abrir as evidências
de cada procurador. Empate, ausência de evidência suficiente ou leitura parcial
não produzem indicação. A análise não seleciona o destinatário, não altera
a fila e não encaminha nada. O fluxo manual continua disponível. OCR de
páginas sem texto e teste com autos reais não fazem parte desta entrega.

### Acesso institucional e Procuradoria de Teste

A migração aditiva `docs/sql/comunicacoes-acesso.sql`, após `comunicacoes-cargos.sql`,
abre **Comunicações** e **Triagem** a membros ativos da instituição, sem ativação
individual ou por instituição. Comunicações mostra a caixa pessoal e Triagem
analisa um PDF local, sem enviar seu conteúdo, encaminhar ou dar ciência. A
consulta de nome e OAB/UF depende da associação ativa e usa apenas cadastro
da instituição escolhida.

**Novas** e **Devolvidas** aparecem ao Distribuidor designado e ao gabinete do
PGM autorizado. O Distribuidor dedicado vê sua fila; o Procurador-Geral e os
membros ativos do gabinete dele podem agir na fila da mesma instituição. Gabinetes irmãos não
recebem esse acesso pelo título de assessor. A devolução preserva o distribuidor
original; a caixa pessoal continua restrita ao destinatário.

O menu administrativo do CEO não acessa Comunicações. A troca para a
**Procuradoria de Teste** exige uma associação ativa do titular na instituição
designada e workspace operacional ativo. Aplica exatamente o cargo e o gabinete
cadastrados, sem atribuir permissões de distribuição automaticamente. A Triagem
usa o mesmo cadastro profissional vinculado à associação institucional, sem
cadastro fictício nem acesso ao cadastro de outra instituição.

A migração aditiva `docs/sql/comunicacoes-paridade.sql`, após
`comunicacoes-acesso.sql`, preserva as comunicações e prazos anteriores sem
regravação. Se houver comunicações no piloto legado, o titular pode consultá-las
em **Comunicações arquivadas** e abrir o prazo original quando disponível;
esses registros não se tornam atribuições novas. O fluxo atual usa os mesmos
critérios institucionais e de autoria, sem consulta judicial externa.
