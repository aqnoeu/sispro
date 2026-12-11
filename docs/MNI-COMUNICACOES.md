# Candidata Web 1.25.0 — avisos MNI na fila de Comunicação

Sem alterar Drive, Windows, cadastro manual, sigilo dos autos ou publicação oficial. O cliente de consulta veio do PR #24; este PR parte da main vigente, sem incorporar o restante da antiga 1.20.0.

## Fluxo
1. Na aba Comunicações, com o recurso habilitado e o perfil Distribuidor/PGM ativo, selecionar a instituição autorizada e clicar em **Sincronizar avisos do MNI**. Nenhuma sincronização automática em segundo plano.
2. O servidor revalida a sessão com o RPC já usado por Comunicações (inclui MFA quando aplicável). A instituição, o distribuidor designado, o grau, o destino HTTPS e as credenciais MNI são configuração privada de servidor. A autorização também é revalidada no banco no momento de inserir o lote.
3. O servidor envia apenas **consultarAvisosPendentes**. Não abre autos, teor da comunicação, ciência, protocolo ou assinatura. Recusa redirecionamentos e limita o tempo e o volume da resposta. Não registra XML bruto, segredos, nomes de partes ou binários.
4. O importador apenas aceita o subconjunto validado do MNI 2.2.2. Importa identificador, CNJ, código de classe e tipo, com registro de origem e data interna de importação. A data de disponibilização do aviso não é vencimento e não é usada para calcular prazo. Só entram avisos com sigilo zero e cujo documento do destinatário coincida com o CNPJ configurado. Sigilo, destinatários ausentes e divergências não são liberados para a fila; a tela só informa a quantidade não importada.
5. Os novos avisos entram na fila do distribuidor configurado, visível também ao titular PGM. A referência é única por procuradoria, tribunal, grau e aviso. Nova consulta não reabre item, não altera atribuição nem duplica prazo. Se o identificador reaparecer com outro processo, o lote é rejeitado.
6. No encaminhamento de um aviso MNI, o distribuidor informa um vencimento **já confirmado**, pois o aviso pendente não o fornece. Registro da data e encaminhamento são atômicos. Depois disso, reaproveita-se o recebimento já existente em Minutas. O ato interno não é ciência judicial.

## Ativação posterior
- A candidata fica desligada sem **dois controles explícitos**: `VITE_MNI_NOTICE_SYNC=approved` (oferta no build) e `MNI_NOTICE_SYNC_ENABLED=approved` (servidor). Não usar dados de produção até validar acesso e contrato da instalação alvo.
- Validar em banco descartável e só depois aplicar `docs/sql/mni-comunicacoes.sql` sobre a versão vigente das Comunicações. O RPC de importação é exclusivo da conta de serviço; o navegador não pode cadastrar registros como se viessem do MNI.
- Preparar `MNI_222_NOTICE_BINDING` no servidor (uma instituição e grau nesta primeira versão): `institution`, `distributor`, `court` = TJES, `degree`, `recipient` (CNPJ da parte destinatária), `endpoint`, `idConsultante` e `senhaConsultante`. Nenhuma credencial padrão ou URL presumida. A versão suporta usuário e senha em HTTPS; se o destino exigir outro meio, adaptar antes de ativar. Segredo `MNI_SUPABASE_SERVICE_ROLE` e Supabase configurados apenas no servidor, nunca em variáveis públicas.
- O parse de produção faz validação estrita do envelope e dos campos consumidos, não valida todo o XML contra XSD em cada chamada. A amostra fictícia usada em testes foi revalidada offline com os XSDs 2.2.2 fornecidos. Antes da ativação, testar também as respostas do serviço configurado e confirmar que os campos de destinatário e sigilo são preenchidos conforme esperado. Não concluir que houve homologação com TJES a partir dos testes desta branch.

## Testes
`npm test` inclui casos do adaptador, isolamento, bloqueio de teor/consulta, validação de metadados e chamada ao RPC. O workflow PostgreSQL executa a migração e a regressão com dados fictícios. O teste web confere sincronização, repetição de avisos e encaminhamento após informar o vencimento. Nenhum teste precisa de credencial judicial real.
