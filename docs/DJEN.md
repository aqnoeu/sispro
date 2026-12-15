# Consulta pública ao DJEN no CIP

Aba Comunicações, bloco **Publicações do DJEN**: consulta manual ao TJES usando a OAB e a UF do Perfil autenticado. A rota usa apenas a API pública de consulta (GET), sem senha judicial, segredo de serviço, gravação, workflow ou integração com MNI. Aceita até 31 dias por pesquisa e 50 páginas; mostre o portal oficial em caso de falha. Datas são de disponibilização, não de vencimento. A consulta não altera a fila de triagem, não abre autos e não registra ciência. Não substitui o acompanhamento oficial.

A API do DJEN é confirmada pelo [portal do CNJ](https://comunica.pje.jus.br/consulta) e seu [Swagger](https://hcomunicaapi.cnj.jus.br/swagger/index.html). O cliente público do portal usa `GET /api/v1/comunicacao` e os filtros de OAB, UF, tribunal, intervalo de disponibilização e página. A rota do CIP delega a leitura do próprio perfil ao RPC autenticado já existente e não aceita OAB arbitrária no pedido.

A candidata exige `VITE_DJEN_ENABLED=approved` no build e `DJEN_ENABLED=approved` no servidor. Não exige migração própria. Configuração de origem opcional `DJEN_ORIGIN` (por padrão o domínio oficial). Nunca habilitar os flags antes de confirmar resposta pública, filtro e certificado a partir do ambiente hospedado. O teste da API a partir do ambiente de desenvolvimento recebeu HTTP 403 do CloudFront; isso não foi tratado como lista vazia nem como indisponibilidade geral do diário.

Testes: `node --test tests/djen.test.mjs` e teste local de navegador com `TEST_DJEN=yes`, usando exclusivamente dados fictícios. O build comum do site e a edição Windows não ativam o recurso automaticamente.
