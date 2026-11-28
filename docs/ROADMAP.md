# Roteiro — Sistema Procuradorias

## Implementado
- 1.8.1: subperfil operacional do CEO na Procuradoria de Teste identificado como Procurador, sem menu administrativo ou rotas de usuários/setores/gabinetes. Painel operacional compartilhado com os demais usuários. Identificador técnico e workspace de teste preservados; sem migração de dados ou mudança das permissões globais do CEO. Níveis operacionais de homologação mantidos. Testes de sessão, rotas e navegador atualizados; CI, release e homologação real a confirmar.
- 1.0.18: interface, perfis locais/demonstração, processos, prazos, etiquetas, cartões, detalhes e autos com PDFs locais. CI web e Windows aprovado, 10/10 testes.
- 1.0.19: OAuth desktop, PKCE, callback loopback, drive.file, credenciais e tokens protegidos. CI web e Windows aprovado, 13/13 testes.
- 1.0.20: provedor Drive, pastas por processo, envio explícito, SHA-256, listagem e recuperação. CI web e Windows aprovado, 15/15 testes, incluindo API simulada. Sem teste real da conta Google ou Windows interativo.
- 1.0.21: linha do tempo, tipo editável, data de juntada explicitamente informada, ID externo opcional e ID interno, busca por nome/tipo/ID, filtros de origem, tipo e intervalo, ordenação cronológica. Metadados no banco local por processo e identificador de documento; não sincronizados com Drive. Datas legadas são referência/armazenamento, não juntada judicial confirmada. Novos testes adicionados; CI a confirmar.
- Conta Drive vinculada ao dispositivo; permissões herdadas do Drive. Perfis locais não equivalem a autenticação institucional. Não usar dados reais antes de revisão de segurança/LGPD. Deduplicação serial por dispositivo, não transacional entre computadores.

## Próximas etapas
1. Confirmar CI 1.0.21 e validar Windows com credencial OAuth desktop e conta de teste, importação de PDF fictício, visualização, reinício, upload, listagem, download, duplicidade e offline. Testar metadados e filtros.
2. Registro de alterações documentais local (auditoria operacional), backup e restauração dos arquivos e metadados, sem incluir tokens OAuth no backup.
3. Autenticação institucional real, permissões efetivas, avaliação de banco compartilhado e revisão LGPD.

## Prompt próximo passo
Valide CI 1.0.21, corrija falhas e execute os testes disponíveis. Implemente histórico de alterações documentais e backup/restauração local de arquivos e metadados, com confirmação, validação de integridade e sem incluir tokens OAuth. Preserve os arquivos do Drive e a identidade visual. Se não houver credencial autorizada ou Windows interativo, registre a limitação. Atualize ROADMAP.md, publique a versão e apresente checklist e botão de próximo passo.


## Web oficial — administração CEO
- Migração administrativa aplicada no Supabase existente: instituições, cargos, membros, setores, gabinetes, catálogo e permissões. RLS restrito ao CEO ativo. Procuradoria de Teste cadastrada. Cadastro Auth, painel e aplicação das permissões aos módulos ainda pendentes; não usar dados reais até validação.

- Integração do código web-auth à main e painel CEO para CRUD administrativo via RLS. Vincula contas Auth existentes; criação de credenciais e aplicação de níveis aos módulos jurídicos ainda pendentes. Testes e deployment a confirmar.

- Commit 98deb8a: Vercel production READY, CI web e Windows success. Edge Function sispro-ceo-accounts ativa, UI de contas e catálogo completo de mecânicas por instituição. CEO confirma titularidade do e-mail e define senha inicial (mín. 12 caracteres); troca de senha pelo titular e testes reais pendentes. Revogação via perfil ativo/RLS; validar sessões abertas. Permissões dos módulos jurídicos ainda pendentes; não usar dados reais antes de validação.

- Proteção conservadora do JSONB aplicada: leitura integral exige acesso de leitura a todas as mecânicas do catálogo; gravação integral exige edição de todas. CEO preservado. Acesso granular filtrado por coleção ainda necessário. Perfil web recebe troca de senha mediante confirmação da senha atual e tentativa de logout global; revogação de JWT já emitido ainda precisa de teste. Sem teste real de senha/contas nesta etapa.

- RPC granular para workspace individual: leitura filtrada e escrita por coleções alteradas, revisão otimista; acesso direto ao JSON integral revogado. PGM mantém caminho isolado. Mapeamento inicial explícito (processos, prazos, agenda, autosMetadata, etiquetas); demais coleções bloqueadas para não CEO até inventário. Testes de sessão, navegação e publicação pendentes.

- Mapeamento de jurisprudência e usuários aplicado no banco oficial e conferido. Níveis do RPC carregados no login de usuário comum; menus e rotas filtrados, administração institucional ainda restrita ao CEO. Cadastro individual de prazo usa o mesmo batch atômico do cadastro em lote (atomicidade por prazo, não por lote inteiro); backend valida todas as coleções modificadas. Testes unitários dos quatro níveis adicionados. Botões específicos por página, testes de API com contas reais e atualização dinâmica de permissões durante sessão pendentes.

- Commit 2e9d2d1 Vercel READY; CI ainda na fila quando consultado. SQL session_valid exige sessão Auth ativa e invalida sessões anteriores à revogação mesmo após reativação. Exclusão de documentos inteiros exige nível 3. Teste SQL transacional dos níveis 0–3 e revogação aprovado; nenhuma conta real usada. Edge CEO v2 consulta perfil sob JWT do solicitante. Atualização de permissões a cada 30 s, controles principais de edição e exclusão condicionados; inventário completo de ações e testes reais de Auth/HTTP pendentes. Plano gratuito mantido.

- 2e9d2d1: Vercel READY, CI web/Windows success. Trigger de troca de senha em auth.users invalida sessões anteriores pelo marco de revogação; teste transacional com conta fictícia aprovado. Teste SQL reprodutível incluído. Avisos do advisor: dois RPC SECURITY DEFINER intencionais (revisar arquitetura) e proteção de senhas vazadas desativada. HTTP real bloqueado por DNS no ambiente de execução; testes Auth reais e auditoria de todos os controles ainda pendentes.

- 0e44b0c confirmado READY e CI web/Windows success. RPCs privilegiadas movidas para sispro_private com wrappers invoker; regressão SQL aprovada, advisor restou apenas proteção de senhas vazadas (Pro). Restrições de consulta/edição/exclusão no detalhe de jurisprudência e atalhos do dashboard; edições de processo e prazo agrupadas em uma transação, exigem edição de ambos devido à sincronização. Autenticação real HTTP e teste visual CEO/PGM pendentes (DNS indisponível no ambiente); sem alterações em contas existentes ou plano.

- e8dddff: Vercel READY, CI web/Windows success, 34/34 testes web. HTTP 200 oficial. Corrigido descarte de estado da interface ao mudar níveis (remontagem do Workspace), identificação explícita de edição no painel e mensagem antiga de permissões. Acrescentados testes unitários de refresh, CEO/PGM e troca de senha; workflow Chromium sobre URL oficial com fixtures interceptadas e smoke público sem autenticação. Não são logins reais; nenhum dado fictício persistido. Navegador conectado indisponível e DNS do container bloqueado, homologação autenticada real ainda pendente. Nenhuma migração repetida, plano gratuito sem alteração.

- CEO: interface separada em administração interna, procuradorias, credenciais globais e catálogo global; seleção e CRUD institucional usam o escopo escolhido. Procuradoria de Teste: habilitadas 8/8 mecânicas, adicionados setor/gabinete fictícios e quatro cargos de homologação com 32 permissões (níveis 0–3), conferidos via SQL no projeto oficial. Nenhuma conta criada nem registro de outra instituição alterado. O subperfil PGM continua isolado; cadastro institucional via CEO, gestão de usuários pelo PGM e logins reais dos quatro níveis ainda pendentes. Fixture Chromium adaptada; CI e deployment a confirmar.

- Revisão a pedido do responsável: removidos somente os quatro cargos de homologação sem vínculo e suas 32 permissões. Cargo original Procurador mantido, vinculado ao CEO com subperfil de teste ativo e nível 3 nas oito mecânicas; conferido no banco oficial. Inclusão de exclusão transacional de cargos de teste via RPC restrito ao CEO com sessão válida; impede excluir cargos vinculados e instituições não-testes. Cadastros de outros cargos ficam a critério do responsável. CI/deployment e teste de navegador a confirmar.

- Revisão da estrutura: cargos institucionais fixos (PGM, Assessor do PGM, Procurador, Assessor e Estagiário), sem criação/exclusão individual de tipos no painel institucional. Provisionamento na criação de instituições, mantendo permissões existentes e novas funções sem autorização por padrão. Vínculo nominal de conta com cargo e gabinete, FK composta para impedir lotação em outra instituição; composição exibida no gabinete. Áreas do CEO separadas visualmente; cadastro duplicado de permissão atualiza o registro e mensagens de conflito diferenciadas. Código original PGM-AMUR não localizado nos repositórios/arquivos acessíveis; reconstrução baseada na estrutura informada pelo responsável, não recuperação literal. Gestão no subperfil PGM e homologação real ainda pendentes.

- 1.0.22: consolidação das alterações web desde a 1.0.21 (separação administrativa, cargos fixos e vínculos com gabinetes). Versionamento obrigatório registrado em AGENTS.md; CI da prévia exige incremento em cada push para main. Deployment web e release Windows a confirmar separadamente; testes reais de cadastro continuam pendentes.

- 1.0.23: matriz de níveis de acesso por mecânica e cargo, incluindo níveis ausentes (0) e mecânicas desabilitadas somente leitura. Edição local, cancelamento e gravação em lote apenas das células alteradas via upsert RLS existente (CEO), sem migração nem alterações automáticas nos níveis atuais. Teste de cliente e fixture Chromium adicionados; CI/deployment/release Windows a confirmar.

- 1.0.24: configuração OAuth do Google Drive por Client ID e Client Secret no Windows, importação JSON opcional, mesma validação e armazenamento criptografado do fluxo anterior. A interface web esclarece que a conexão real ainda não está disponível; credenciais web exigem backend próprio, não armazenar segredos no navegador. Teste de validação manual adicionado; CI, publicação e conexão Google real a confirmar.

- 1.1.0: configurações em abas Barra de tarefas, Etiquetas, Google Drive. Formulário de credenciais OAuth Web no subperfil PGM de teste, Vault criptografado com RPCs exclusivos do servidor, Edge Function sispro-drive-test (autenticação explícita, escopo drive.file, PKCE, state de uso único, CAS, autorização em popup e teste/revogação). Não há integração de PDFs web nem suporte às demais instituições nesta etapa. Nenhum segredo real inserido; validação real depende de cliente OAuth Web autorizado e consentimento. CI/deployment a confirmar.

- 1.1.1: corrigido redirecionamento legado de administradores em Prazos, cadastro em lote e Ofícios e Agenda. As páginas agora verificam as mecânicas em vez de bloquear o PGM por isAdmin; escrita sincronizada de prazo exige nível 2 em processos e prazos. Agenda não apresenta prazos sem leitura autorizada e mantém valores de formulário durante atualizações da coleção. Corrigida validação de datas SAJ em fusos horários positivos. Teste de regressão Chromium com dados fictícios e persistência simulada para PGM (prazo, lote e ofício/agenda); CI, deployment e uso autenticado real a confirmar. Nenhuma alteração de banco, permissões existentes ou credenciais Drive.

- 1.2.0: autos web no PGM de teste com upload PDF até 5 MB, pastas por usuário/processo criadas no primeiro envio, listagem e leitura restritas ao processo existente, busca de texto indexado pelo Drive, hash SHA-256 para identificar duplicatas sequenciais, nova versão como arquivo independente ligado ao anterior e exportação ZIP (50 MB/200 documentos, índice e links externos sem baixar terceiros). Visualizador blob autorizado por CSP. Sem alterar credenciais, registros ou integração Windows existente. OCR dedicado, assinatura eletrônica autorizada, deduplicação concorrente, suporte institucional compartilhado, teste Google real e homologação de PDFs no navegador continuam pendentes. CI e deployment a confirmar.

- 1.3.0: autos digitais reformulados com referência à organização do manual do PJe/TJMG (cabeçalho expansível, cronologia decrescente, pesquisa e filtros recolhíveis, movimentos internos identificados, seleção e paginação de documentos, área de PDF, menu de ações e edição de dados/demandas no mesmo ambiente). Marca Sistema Procuradorias preservada; favoritos temporários por sessão da página; sem atos, assinaturas ou protocolos judiciais inventados. Integração Drive, importação, metadados, versões e exportação preservados. Teste visual real, CI e publicação a confirmar.

- 1.3.1: removida a faixa permanente de homologação do espaço de trabalho PGM autenticado, por solicitação do responsável. Mantida a identificação institucional no perfil, a faixa da demonstração pública e todo o isolamento/autenticação/armazenamento existente. Regra registrada em AGENTS.md; testes Chromium adaptados para confirmar ausência da faixa e acesso ao perfil PGM. Nenhum dado ou regra de autorização alterados. CI e deployment a confirmar.

- 1.3.2: cabeçalho compacto para todos os usuários (chip com menu Perfil/Configurações/Sair; ícone de alternância apenas quando canTestPgm), removido indicador de armazenamento. Exclusão de processo nos detalhes restrita a nível 3, confirmação explícita, feedback e persistência pelo CRUD existente; sem exclusão em cascata de prazos separados, metadados ou PDFs. Nenhum registro removido durante a implementação; testes/deployment a confirmar.

- 1.3.3: corrigida herança de cor da seta do menu de usuário no cabeçalho azul; ícones de expansão e alternância explicitamente brancos e ícones do menu branco em azul de contraste. Foco branco e espessura Lucide padronizada. Manual de identidade atualizado e teste de cor computada adicionado. Nenhuma alteração de dados ou permissões. CI/deployment e validação visual autenticada a confirmar.

- 1.4.0: cadastro de processo em diálogo branco compacto com abas, rodapé fixo e leitura local de texto PDF via PDF.js 6.5.438. Sugestões conservadoras por campos explícitos, revisão e preenchimento somente de campos vazios; não envia PDF a IA/Drive e não calcula prazo. Limite 25 MB/30 páginas de texto; OCR de scans e anexação automática ainda não implementados. Prazo e último protocolo opcionais, inclusive vencimento de demanda individual; histórico registra data de cadastro, não inventa data de protocolo. Testes de extração e layout/gravação sem prazo adicionados. CI e deployment a confirmar.

- 1.4.1: sessão web restaurada após F5/atualização na mesma aba com sessionStorage limitado ao token de acesso, UID, validade e perfil solicitado. Sem senha, refresh token, registros ou credenciais Drive no armazenamento da sessão. Validação real do usuário/perfil/permissões antes de abrir rota existente; troca CEO/PGM preservada, logout/expiração/revogação limpam sessão, falha transitória permite tentar novamente sem perder a rota. Prazo de validade original do token mantido; formulários não salvos não persistem. Testes adicionados; CI e publicação a confirmar.

- 1.4.2: barra de autos branca com altura mínima de 52 px, identificação em duas linhas e área clicável restrita; etiquetas de matéria, competência, gabinete e perfil exibidas somente para leitura, respeitando visibilidade e escopo existentes; andamento atual exibido quando informado. Download integral ZIP transferido ao menu do processo, download individual preservado. Sem mudanças de dados, sessão ou permissões. Teste visual com fixtures adicionado; CI/deployment a confirmar.

- 1.4.3: autos digitais ocupam toda a altura útil do navegador em desktop com flexbox, sem subtração fixa de cabeçalhos, borda/rodapé vazio ou margem inferior. Cronologia e PDF mantêm rolagem independente; dados expansíveis e avisos reduzem a área de trabalho automaticamente. Em janelas muito baixas e telas móveis preservada rolagem natural para acessibilidade. Sem mudanças de dados ou permissões. Teste de preenchimento vertical em múltiplas resoluções adicionado; CI/deployment a confirmar.

- 1.4.4: cadastro compacto em abas; somente CNJ obrigatório, prazos não calculados nem preenchidos pela leitura. Importação local de PDF até 100 MB, separação conservadora por ID/página PJe com blocos sem identificação preservados, ZIP e tentativa de anexação aos autos autorizados. Arquivos derivados não preservam assinaturas digitais; original permanece no dispositivo. OCR, classificação sem marcadores, teste com PDF PJe real e CI/deployment pendentes. Limites de armazenamento existentes (5 MB web por arquivo, 25 MB Windows) preservados.

- 1.4.5: CI visual fixado em Ubuntu 24.04 porque Playwright 1.56.1 não suporta Ubuntu 26.04. Adicionado teste de importação real no Chromium com PDF sintético PJe (capa, duas peças, quatro páginas), sem prazos. Homologação pendente.

- 1.4.6: árvore de documentos e movimentos reduzida para 320 px no desktop; removida a fileira de cinco ícones sob a pesquisa. Importação permanece no menu do processo, que recebe filtros, atualização, favoritos e ocultação/exibição da árvore. Pesquisa e marcadores de eventos preservados; visualizador utiliza o espaço recuperado. Sem mudança de registros, sessão ou permissões. Teste de layout e menu adicionado; CI/deployment a confirmar.

- 1.4.7: reconhecimento de parte ativa no formato de tabela PJe, inclusive iniciais anonimizadas, papel REQUERENTE antes de advogado vinculado na mesma linha, e papel em linha separada. Prioriza a capa; múltiplas partes ambíguas não são inventadas. Fixtures fictícias adicionadas; validação com PDF original pendente.

- 1.4.8: cartões da árvore com raio 8 px e marcadores de 8 px sem ícone, centralizados verticalmente nos cartões e alinhados à linha. Divisória arrastável em desktop, ajuste por teclado (setas/Home/End), largura inicial 320 px, limites 220–650 px e máximo de 55% da janela. Preferência local por perfil, sem dados processuais. Layout empilhado preservado em telas estreitas. Testes de arraste, persistência, teclado e alinhamento adicionados; CI/deployment a confirmar.

- 1.4.9: diálogo de cadastro com altura intrínseca (max-content), centralizado e limitado ao viewport; elimina o espaço vazio após o rodapé causado por inset:0 e height:auto. Rolagem apenas se conteúdo exceder a altura disponível. Teste de regressão nas quatro abas e três resoluções; homologação a confirmar.

- 1.4.10: web aceita PDFs até 100 MB por peça via Drive resumable, blocos de 2 MB, download em ranges, sessão cifrada vinculada ao usuário/processo e verificação de SHA-256 retornado pelo Drive. Anexação continua após falha individual, retenta pendências na mesma janela; autos existentes recebem importação e separação de PDF completo, sem recriar cadastro. Exportação ZIP até 300 MB. Mantido limite desktop 25 MB e autorização CEO/PGM de teste. Testes unitários simulados adicionados; homologação real Drive pendente.

- 1.4.11: largura padrão da árvore aumentada de 320 para 330 px, sem sobrescrever ajustes personalizados salvos. Duplo clique na divisória restaura o padrão; arraste e teclado preservados. Linha cronológica conecta somente marcadores consecutivos do mesmo dia, sem pontas antes do primeiro ou após o último; registro isolado mostra apenas a bolinha. Testes de regressão atualizados; CI/deployment a confirmar.

- 1.4.12: capa PJe arquivada fora da navegação normal, acessível no menu e ZIP. Índice da capa fornece ID, título, tipo, data e hora, distingue assinatura/juntada/protocolo; metadados vinculados ao documento por ID, sem substituir campos manuais. Recuperação de metadados pela capa arquivada ou PDF original, sem reenvio. Testes sintéticos; PDF original e produção a homologar.

- 1.4.13: índice aceita data e hora quebradas em linhas físicas distintas e evita reexaminar páginas anteriores durante leitura. Testes sintéticos adicionados.

- 1.4.14: ordem padrão dos autos segue a sequência explícita do índice PJe quando completa, ou a página inicial original quando parcial/ausente (inclusive PDFs antigos, pelo nome). Árvore, navegação anterior/próximo e ZIP compartilham a ordem; movimentos internos ficam depois no modo PJe. Ordem por data permanece como filtro opcional. Data de upload não substitui data judicial não identificada. Testes de ordem e fallback adicionados; validação com exportação real pendente.

- 1.4.15: reconstrução de IDs quebrados em duas linhas na coluna estreita do PJe, cabeçalho de assinatura em duas linhas e leitura geométrica das quatro colunas; atualização compara IDs completos já arquivados, sem reenviar arquivos. Diálogo translúcido branco com símbolo azul animado durante leitura e gravação do índice. Testes sintéticos reproduzem a estrutura da tabela; PDF original não disponibilizado para homologação.

- 1.4.16: linha da árvore contínua entre todos os registros visíveis, inclusive entre datas diferentes. Cabeçalhos de data preservados, conectores passam pela margem esquerda e terminam nos centros das bolinhas inicial e final; registro único permanece sem linha. Sem alteração de largura, ordenação, registros ou permissões. Teste de regressão entre datas adicionado; CI/deployment a confirmar.

- 1.4.17: cronologia judicial decrescente prioritária, empate por ordem do índice, fallback de página sem inventar datas. Anexos contíguos de tipo compatível e timestamp idêntico agrupados no cartão da peça principal, linha cinza e seleção azul individual. Cache de PDFs em memória por usuário/perfil/processo (64 MB/12 documentos), deduplicação de leituras e sem pré-visualização durante importação. Testes de agrupamento, ordem e cache adicionados. Velocidade real no Drive e vínculo inferido pendentes de homologação.

- 1.4.18: cartões de documentos da árvore exibem somente ícone, ID/nome e horário quando disponível; removidos cabeçalho redundante de tipo e linhas auxiliares de origem/assinatura/protocolo/versão. Metadados persistidos, filtros, agrupamento de anexos, visualização e exportação não alterados. Texto cinza suave #5B6873 em peso 500; seleção permanece azul. Movimentações internas continuam identificadas. Teste visual adicionado; CI/deployment a confirmar.

- 1.4.19: horário do documento principal alinhado à direita na primeira linha do cartão, em coluna própria sem sobreposição. Nome/ID quebram naturalmente em larguras menores; anexos conservam agrupamento e horário compartilhado já exibido no principal. Menor padding vertical do cartão. Dados, cores, seleção, divisória e movimentações internas preservados. Teste de layout com nome longo e horário explícito adicionado; CI/deployment a confirmar.

- 1.4.20: pequenos bicos brancos nos cartões da árvore, centralizados verticalmente em relação aos marcadores, com contorno suave e sombra discreta para profundidade. Alteração exclusivamente visual; agrupamento, ordem, seleção e armazenamento preservados. Homologação visual pendente.

- 1.4.21: bico dos cartões ampliado de 9 para 13 px, mantendo alinhamento aos marcadores, e sombra ligeiramente mais pronunciada. Alteração exclusivamente visual; homologação no navegador pendente.

- 1.4.22: logo institucional estática no overlay translúcido de atualização de índice, importação e atualização explícita da árvore; porcentagem baseada em etapas efetivas (estimativa ponderada por páginas, arquivos, bytes enviados e gravação), sem temporizador fictício e sem 100% antes de concluir. Atualização de lista sem progresso granular permanece em 0% até resposta. Abertura de PDF sem logo, com texto e percentual de bytes recebidos quando disponível; cache e mensagens de erro preservados. Dados e permissões inalterados. Teste de regressão adicionado; CI/deployment a confirmar.

- 1.4.23: agrupamento visual de peças PJe contíguas com a mesma data/hora e natureza temporal do índice, sem exigir tipo reconhecido ou ranks consecutivos. Registros internos e arquivos sem timestamp judicial não agrupados. Traços horizontais de 10 px na árvore de anexos, com folga antes do ícone. Navegação e PDFs preservados. Testes sintéticos adicionados; homologação visual pendente.

- 1.4.24: suavizado apenas o destaque da seleção na árvore de autos, com texto/ícone azul acinzentado #456477 e fundo #EDF2F5. Mantidos horário, pesos, seleção acessível, geometria e paleta institucional restante. Teste de cor atualizado; CI e publicação a confirmar.

- 1.4.25: registro administrativo de cadastro inicial oculto permanentemente da árvore dos autos (sem exclusão do histórico). Atualização de metadados pela capa arquivada ou PDF original usa skeleton screen com estrutura da árvore/visualizador, logo azul discreta e aviso de carregamento; mantém progresso por etapas sem porcentagem grande. Outros fluxos de carregamento inalterados. Teste unitário de ocultação adicionado; homologação visual pendente.

- 1.4.26: skeleton screen também na abertura dos autos, até concluir leitura do processo, metadados, prazos acessíveis e listagem dos armazenamentos autorizados. Progresso indeterminado sem porcentagem fictícia; erros e listas vazias encerram a espera após resposta. PDF individual carrega separadamente, sem bloquear toda a árvore. Teste de regressão com listagem Drive retardada adicionado; homologação pendente.

## Administração institucional — 1.4.27
- Painel CEO separado em indicadores, equipe interna, instituições e configurações. Gabinetes em cartões, setores como abas, sigla institucional dinâmica; criação de conta e vínculo no contexto institucional. Níveis de acesso ocultos, regras de segurança preservadas. Migração aditiva de identificação institucional aplicada; registros antigos mantidos. Cadastro usa operações existentes; se a conta for criada e o vínculo falhar, permite recuperar pela conta existente. Homologação real de criação e vínculo pendente.

- 1.4.28: modal administrativo nativo (top layer), fundo integral, cabeçalho e ações visíveis com rolagem interna, Escape e teste de regressão responsivo. Sem mudanças de dados ou permissões.

- 1.4.29: cartões de instituições maiores, abertura pela superfície principal e pelo nome, edição independente e indicadores de vínculos/gabinetes. Teste de regressão de navegação adicionado.

- 1.4.30: diretório institucional com resumo real de instituições, gabinetes e usuários únicos vinculados; painel de conteúdo delimitado; ação Editar instituição com texto; pluralização e estado vazio. Sem alterações no banco ou permissões.

- 1.4.31: cabeçalho institucional com ícone, hierarquia tipográfica, gradiente suave e ação de atualização discreta; escopo limitado ao diretório de instituições.


## 1.5.0 — Minutas por vencimento (primeira etapa)
- Nova aba Minutas no ambiente jurídico, agrupada pela data dos prazos reais, com prateleiras horizontais, filtros de elaboração, etiquetas herdadas e acesso aos autos.
- Editor inicial de texto simples, salvar/continuar/concluir, comentários e responsável identificado. Dados da minuta ficam no próprio registro do prazo, sem duplicação ou migração de banco; conclusão da minuta não altera o status do prazo. Exclusão do prazo segue a política existente e remove o conteúdo vinculado; avaliar arquivamento independente antes do uso definitivo.
- Permissões herdadas de Processos (leitura) e Prazos (leitura/edição); CEO fora do ambiente jurídico. Sem IA, assinatura, exportação ou protocolo. Contagem de dias corridos apenas informativa; o vencimento cadastrado permanece a referência.
- Testes unitários incluídos; homologação de navegador autenticado, CI e publicação pendentes.

- 1.5.1: cabeçalho ilustrado original em SVG para o diretório de Instituições, indicadores integrados e ações centralizadas no cabeçalho. Mantidas as mudanças de Minutas 1.5.0; sem alterações no banco.

- 1.5.2: preenchimento da fachada central da ilustração institucional harmonizado com o azul-claro do fundo e dos edifícios laterais; contornos e layout preservados.

- 1.5.3: cadastro manual de prazos dentro do processo centrado no vencimento, calendário nativo, descrição opcional, cartões compactos e informações complementares recolhidas. Novos prazos exigem data válida; registros antigos sem data mantidos. Sem migração de dados. Homologação de navegador autenticado e publicação pendentes.


## Editor de Peticionamento — 1.6.0 (etapa 1 de 6)
- Rota exclusiva de edição protegida, sem navegação comum, identidade institucional, dados do prazo/processo e retorno às Minutas; superfície contínua com dimensões de referência A4 (não é paginação real).
- Motor ProseMirror (MIT), documento JSON versionado e esquema restrito a texto, parágrafos, listas e marcas de formatação. Fontes/tamanhos permitidos, alinhamento, recuo básico, negrito, itálico, sublinhado e histórico de edição. Texto legado convertido apenas na abertura, sem alteração até salvar; texto simples mantido para compatibilidade.
- Gravação condicional no prazo existente, verifica escopo, permissões atuais, status e revisão da minuta antes de gravar; conflitos e falhas mantêm edição em memória. Aviso de alterações não salvas no retorno, navegação e recarga; nenhuma persistência paralela de conteúdo no navegador. Concluir não significa protocolar. O vínculo com o prazo e a limitação de exclusão continuam.
- Testes unitários e navegador com backend simulado incluídos. CI, publicação e homologação autenticada real a confirmar. Etapa 2 somente após aprovação; etapas 2–6: formatação avançada; paginação/estrutura; inserções; exportação/compatibilidade; especialização jurídica.

## Comunicações processuais e protocolos — 1.6.1
- Cartões de processos com todos os vencimentos pendentes discretos, inclusive vencidos sem protocolo; sem contadores ou cores fortes. Autos: envelope com histórico, filtros, comunicação e resposta vinculáveis a documentos do próprio processo; navegação no visualizador existente.
- Registro manual com data efetiva, ID opcional, peça opcional e seleção de um ou vários prazos; gravação condicional atômica, preservação do vencimento original e da minuta, metadados de auditoria. Não transmite petições. Prazo concluído sem protocolo continua pendente neste painel; suspensos ficam no histórico. Registros legados sem documento próprio precisam ser regularizados em Demandas e prazos antes de registrar protocolo.
- Testes de regressão adicionados; CI, deploy e homologação autenticada ainda precisam ser confirmados. Sem migração ou exclusão de dados.


## Editor de Peticionamento — 1.7.0 (etapa 2 de 6)
- Etapa 1 homologada pelo responsável. Réguas horizontal (21 cm) e vertical (29,7 cm de referência), marcadores de margens e recuos manipuláveis por ponteiro e teclado; configurações numéricas de margens e parágrafo; intervalo de tabulação, estilos Normal, Título, Título 1/2 e Citação, espaçamento entre linhas/parágrafos e limpeza de formatação. Limpeza mantém texto, lista e margens. A tabulação é um intervalo uniforme configurável por parágrafo; paradas de tabulação individuais/alinhadas são uma extensão futura.
- Documento estruturado v2 aditivo: leitura de v1 e texto legado, novos valores validados, gravação pelo mesmo fluxo condicional e permissões; versões anteriores do aplicativo não editam v2. Sem migrações. Folha contínua em A4 de referência, rolagem interna em telas pequenas, sem paginação real.
- Testes de unidade e de navegador (fixtures) ampliados. CI, publicação, Windows e validação autenticada real a confirmar; etapa 3 após homologação.


## Editor de Peticionamento — 1.8.0 (etapa 3 de 6)
- Etapa 2 homologada pelo responsável. Paginação automática por fragmentação CSS multicoluna, área útil de A4 respeitando margens e orientação, folhas lado a lado e navegação/zoom. Um único documento ProseMirror continua editável; nenhuma cópia ou divisão automática do JSON. Quebras manuais em parágrafos de nível superior (Ctrl+Enter; remoção na aba Página), cabeçalho/rodapé de texto simples repetidos (80 caracteres por campo), numeração automática e orientação retrato/paisagem. Zoom de visualização não altera conteúdo. Réguas mantidas na primeira folha, adaptadas à orientação. Empilhamento vertical, quebras dentro de listas e edição rica de cabeçalhos/rodapés ficam pendentes; não é geração de PDF/ impressão.
- Documento v3 aditivo com leitura de v1/v2 e legado, proteção contra formato inválido e permissões/gravação condicionais preservadas. Versões antigas não editam v3. Nenhuma migração. Testes de unidade e navegador com fixtures ampliados; CI geral, Windows, publicação e homologação autenticada real a confirmar.


## Editor de Peticionamento — 1.9.0 (etapa 4 de 6)
- Etapa 3 homologada pelo responsável. Aba Inserir: tabelas ProseMirror (até 20×8 na criação, edição de linhas e colunas, navegação Tab), imagens locais PNG/JPEG/WebP validadas e convertidas em JPEG compacto (até 5 MB de entrada, 220 mil caracteres base64 por imagem e 650 mil no documento), hyperlinks HTTP/HTTPS, símbolos, citações de referência manual e notas de rodapé numeradas que acompanham a coluna/página renderizada. Imagens ficam embutidas no mesmo JSON privado da minuta, sem bucket público, envio externo ou migração; limites protegem o armazenamento existente. Sem preservação de transparência/original. Notas têm até 220 caracteres, reserva uniforme de 42 mm nas folhas com notas no documento; se houver excesso na página, rascunho salvável e conclusão bloqueada até redistribuir. Sem notas multipágina, mesclagem/redimensionamento de células ou pesquisa automática de fontes nesta etapa.
- Documento v4 aditivo, leitura de v1/v2/v3 e legado; novas propriedades validadas e gravação condicional/permissões preservadas. Versões antigas não editam v4. Testes de unidade, navegador com fixtures e regressão ampliados. CI, publicação, Windows e homologação autenticada real a confirmar. Etapa 5 somente após homologação; sem IA, exportação ou protocolo.
