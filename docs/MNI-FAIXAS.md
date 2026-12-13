# MNI: faixa da instituição antes de consultar o PJe

Base técnica: [MNI 2.2.2 do CNJ](https://www.cnj.jus.br/wp-content/uploads/2015/05/interoperabilidade_2.2.2.pdf#page=11).
O Sispro gerencia a fila, mas não reúne respostas de clientes numa caixa comum. O identificador da instituição é escolhido antes da consulta, confirmado com a sessão e encaminhado ao RPC privado no retorno. O PJe não escolhe a instituição interna do Sispro.

## Entrega desta revisão

- O servidor aceita a lista privada `MNI_222_NOTICE_BINDINGS` em vez do vínculo singular `MNI_222_NOTICE_BINDING` (compatível para migração; não configurar ambos). Cada objeto usa o formato anterior: `institution`, `distributor`, `court`, `degree`, `endpoint`, `recipient`, `idConsultante`, `senhaConsultante` e a opção explícita `separatedScience`.
- A lista é provisionada no servidor. O painel manda apenas o contexto de instituição e modo. Não recebe, publica ou escolhe a senha, o destinatário no tribunal ou o endereço. O RPC revalida sessão, MFA, instituição e permissões na gravação.
- A configuração admite 1º e 2º graus do TJES, até um vínculo de cada grau por instituição. O mesmo PJe pode atender mais de uma instituição com vínculos distintos. Outras cortes exigem ampliar a lista de endpoints e o contrato de persistência, incluindo a chave da origem dos autos.
- A sincronização consulta graus autorizados em paralelo. Uma falha de transporte não apaga a importação bem-sucedida do outro; o operador vê o grau pendente. PDFs continuam sujeitos à autorização e ao índice existentes. Não há ciência ou peticionamento.
- O fluxo anterior, acionado no painel, continua disponível e inalterado. As seções abaixo descrevem a candidata para cofres e execução agendada; não houve homologação no PJe real.

## Próximas etapas

1. Criar escopos de cofre (instituição e gabinete/equipe), armazenamento autenticado de segredos com chave separada, conexão por titular e verificação somente de avisos. Não migrar do navegador silenciosamente.
2. Separar a fila durável por instituição e conexão, com cotas por instituição e tribunal, limites de concorrência e alertas genéricos. Isso deve manter a interface fora do caminho dos downloads e ser testado em carga.
3. Integrar perfis e permissões de escritórios, roteamento autorizado e expansão a outros tribunais. Só então validar conexões autorizadas operação por operação.

## Cofres e verificação individual (candidata)

Aplicar em ordem, primeiro em banco isolado: `mni-vault.sql`, depois `mni-vault-connection.sql`. Os cofres de instituição e de gabinete são criados vazios. O titular dirige a operação pela sua sessão e pela lotação ativa; nem o navegador nem a senha escolhem a instituição. A credencial individual não é compartilhada com outros membros nem reutilizada para a sincronização institucional nesta etapa. A listagem realizada pelo botão **Conectar ao PJe** só confirma a credencial: descarta toda a resposta e não importa avisos, autos ou teor. Não dá ciência.

O botão exige `VITE_MNI_VAULT_ENABLED=approved`; a API, `MNI_VAULT_ENABLED=approved` além das configurações server-side Supabase e origem já existentes. `MNI_VAULT_KEY` é uma chave aleatória de 256 bits codificada em base64url, separada do Postgres e nunca exposta ao navegador. `MNI_VAULT_ENDPOINTS` lista apenas metadados autorizados (instituição, tribunal TJES, grau e endpoint HTTPS aprovado), não credenciais. Rotação de chave precisa de estratégia de recriptografia antes de uso em rotina automática; não sobrescrever a chave anterior assumindo que os segredos se recuperam. Cofre local e credencial legada de sincronização continuam intactos. A condição “conectado” indica a última validação bem-sucedida, não uma sessão aberta. Nenhum flag, segredo ou endpoint real foi configurado nesta revisão.

## Listagem periódica sem ciência (candidata, desligada)

- Aplicar `mni-notice-poll.sql` só após os cofres, comunicações e as migrações anteriores. A criação não adiciona tarefa ou autorização. A autorização tem duas etapas: o PGM indica titular, destinatário da caixa autorizada no tribunal e distribuidor; o próprio titular aceita o uso para aquele grau e revisão da sua credencial. Status, consentimento e revogação ficam no RPC autenticado; a tela de gestão desse vínculo ainda não foi publicada nem está incluída nesta candidata. Nenhuma credencial pessoal migra automaticamente para o uso periódico.
- A execução só claim-a faixas com vínculo e permissões ainda vigentes. A fila é por instituição, tribunal e grau; por instituição roda no máximo um lote por vez, com até quatro leases vigentes globalmente e três por disparo. O banco usa lease de 60 s, agenda nova leitura após 15 min se bem-sucedida, e espera crescente até 1 h em caso de falha. O registro dos novos avisos e a conclusão ocorrem na mesma transação. Repetições não duplicam o aviso nem alteram a distribuição existente. Um retorno de conexão revogada ou cuja credencial foi substituída não pode ser gravado; a revogação não desfaz uma requisição HTTP já em trânsito.
- A porta do agendador é um POST sem corpo em `/api/mni-poll`, exclusivamente de servidor para servidor, com um segredo de agendador separado da chave do cofre. Exige `MNI_POLL_ENABLED=approved`, `MNI_POLL_SCHEDULER_KEY` (chave aleatória base64url de 32 bytes), configuração Supabase de servidor e as mesmas definições de conexão por instituição/grau do cofre. O retorno contém apenas contadores. Não enviar credenciais do PJe ao agendador.
- A rotina faz exclusivamente `consultarAvisosPendentes`. Não chama consulta de teor, consulta de autos ou protocolo. Avisos persistidos entram na fila já existente; a rotina não acessa arquivos do Drive. Consultas manuais seguem independentes.
- Não foi cadastrado cron de produção. Para uma janela inferior a um dia, [Vercel Hobby Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) não oferece a frequência necessária. A arquitetura aceita um agendador autorizado em separado, por exemplo [Supabase Cron](https://supabase.com/docs/guides/cron) com controle de acesso ao segredo e monitoramento, após verificação de plano/cotas e antes de qualquer uso real. O intervalo de 15 min é um mínimo entre trabalhos elegíveis, não promessa de entrega do tribunal ou SLA.
