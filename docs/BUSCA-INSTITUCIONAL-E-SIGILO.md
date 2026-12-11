# Busca institucional de processos e sigilo

A barra Web candidata pesquisa apenas no espaço de trabalho autorizado da conta. As regras institucionais abaixo são a próxima etapa, não habilitada. Nenhuma migração aplicada; privilégio atual de edição inalterado.

## Painel inicial
- Campo fixo no centro do cabeçalho azul do Painel, sem fundo branco. Nas demais páginas que usam esse cabeçalho, lupa ao lado do perfil, com expansão, foco no campo e recolhimento por Esc ou clique fora. Busca pelo número CNJ, com ou sem pontuação. Sem aba adicional ou cards novos. A futura consulta institucional deve estar disponível aos perfis ativos da procuradoria, inclusive PGM e Distribuidor, nunca no modo de administração geral sem vínculo operacional.
- Resultados provenientes do servidor: número, procurador formalmente responsável pela distribuição, gabinete e ação “Abrir processo”. Quando ainda não distribuído, mostrar “Aguardando distribuição”. Não promover a sugestão da triagem/OCR a responsável real.
- Mensagem de ausência igual para inexistente e não autorizado; não vazar presença, contagem ou sugestão de sigiloso. Sem busca no payload do workspace de outras pessoas.
- Abrir em consulta. Acesso para leitura não concede edição, redistribuição, alterações em minutas/prazos ou permissão universal de download externo.

## Regra comum no servidor
| Contexto da conta | Processo comum da instituição | Processo sigiloso da instituição |
| --- | --- | --- |
| Membro ativo do gabinete responsável | Consulta | Consulta |
| Membro ativo de outro gabinete, sem papel especial | Consulta | Não aparece nem abre |
| Procurador-Geral titular em contexto operacional | Consulta | Consulta |
| Distribuidor ativo no contexto da instituição | Consulta | Consulta |
| Outra instituição, vínculo desativado ou sem sessão | Não | Não |

Sem gabinete responsável definido para processo sigiloso: somente PGM titular e Distribuidor ativo da instituição. Autorizar pelo papel vigente, não pelo nome do cargo enviado pelo cliente. A troca de responsável muda o gabinete autorizado. Regra de acesso ao detalhe e conteúdo no servidor, não apenas nos resultados.

## Dependência encontrada no código
O painel hoje filtra as coleções do próprio espaço de trabalho. O histórico também particiona por conta e modo operacional. Não mudar RLS dessas coleções para simplesmente ler os espaços alheios. Criar identidade institucional estável, vínculo inequívoco com a distribuição atual e leitura mínima com autorização única. Se houver cópias legadas do mesmo CNJ, não unir nem publicar automaticamente; revisar origem, responsável e classificação antes da disponibilização institucional. Não presumir que sigilo ausente signifique “comum” na importação legada.

Aplicar a regra ao detalhe, aos Autos/PDF e anexos servidos via integração, a minutas, prazos e histórico acessíveis a partir do processo. Preservar o Drive institucional sob controle direto do PGM; nenhum link do Drive exposto pela busca. Sem replicar PDFs ou reconfigurar OAuth.

## Homologação
- Dados fictícios em duas procuradorias com CNJ repetido e pelo menos dois gabinetes na primeira. Verificar exatamente a matriz acima na busca e na abertura, incluindo o histórico e a leitura de documentos.
- Caso comum abre em outro gabinete sem conceder edição. Caso sigiloso não aparece nem no total exibido; URLs ficam inacessíveis a perfis sem vínculo autorizado. Validar gabinete novo e antigo após redistribuição.
- Verificar linha “Aguardando distribuição”, número com/sem máscara, layout móvel/desktop e navegação por teclado. Confirmar sem efeito no login/MFA, Comunicação ou Drive.
