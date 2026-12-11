# Busca de processos no cabeçalho

Candidata Web, sem alterações no Drive, no controle de acesso dos autos ou no instalador. O campo fica no centro do cabeçalho azul do Painel. Nas outras páginas do cabeçalho, a lupa ao lado do perfil expande o campo; Esc e clique fora recolhem. Nenhum carrossel de Pendências ou Jurisprudência.

## Dois resultados para o CNJ exato, com ou sem pontuação

- **Card completo:** número, procurador, parte, classe e valor da causa, com **Abrir autos**. Só é retornado pelo servidor quando o registro é único, está visível no espaço de trabalho da sessão e a mecânica Autos está liberada. Campos ausentes são indicados como não informados.
- **Card restrito:** só número e procurador; no lugar do botão, texto **Autos restritos**. Nenhum campo reservado, link, PDF ou identificador de armazenamento sai no retorno. A mesma procura em outra instituição não vê o registro.
- A procura institucional mínima usa atribuições já encaminhadas ou recebidas em Comunicações. Não trata conta de OCR, responsável sugerido pela IA ou comunicação devolvida como atribuição válida. Atribuições simultâneas divergentes mostram responsável não informado. Para um registro visível no próprio espaço sem atribuição, usa o responsável cadastrado.
- Casos legados não distribuídos e salvos na conta de outra pessoa continuam fora da busca institucional. A candidata não cruza espaços de trabalho legados, não presume classificação de sigilo e não amplia permissões do Drive. Para abrir autos entre contas, permanece necessário vincular o processo institucional ao registro e ao armazenamento corretos, com autorização no servidor.
- Classe e valor da causa aparecem quando já constam no registro; não há preenchimento retroativo automático. Na Web, a aba Processos não oferece criação avulsa. A importação nos Autos existentes e o cadastro de prazos em Minutas permanecem.

## Habilitação controlada

Rodar o SQL em banco descartável com as dependências de Histórico do Processo, Comunicações e política de sessão vigentes. O SQL adiciona uma consulta somente leitura e um índice; não copia registros. Depois da homologação e autorização de migração, aplicar `docs/sql/header-process-search.sql` e somente então habilitar `VITE_HEADER_PROCESS_SEARCH=approved` no build Web. Sem fallback para ler coleções no navegador. A busca não muda o acesso já existente às rotas de Autos.
