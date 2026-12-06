# Produtividade: conexão ao Drive já usado pela procuradoria

**Configurações > Google Drive** preserva o fluxo do PGM de Teste. Somente o Procurador-Geral da procuradoria institucional pode gerenciar a conexão de Produtividade, com sessão e vínculo vigentes. OAuth Web com PKCE usa `https://sispro-eight.vercel.app/drive-callback.html`, sem cadastrar outro aplicativo ou pastas por gabinete.

## Instalação em ordem segura

1. Aplicar `docs/sql/productivity-context.sql`, `docs/sql/institution-drive-vault.sql` e `docs/sql/institution-drive-broker.sql`. O Vault guarda só conexão OAuth, PKCE transitório, referência de infraestrutura e uma chave de transporte aleatória; nunca lançamentos ou índices de competências.
2. Manter o cliente Web já autorizado em `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` na Vercel. Instalar exclusivamente no ambiente de produção, como valor sensível, o mesmo segredo `SISPRO_DRIVE_BROKER_SECRET` gerado pelo Vault. Não imprimir, copiar para arquivos ou compartilhar credenciais, nem usar credenciais do PGM de Teste.
3. Publicar a Edge Function `sispro-drive-institucional` com verificação de sessão. Ela usa a service role apenas no Supabase, nunca na Vercel. Sua porta de saída usa exclusivamente `https://sispro-eight.vercel.app/api/drive-token-broker`. O broker autentica a chave, consulta exclusivamente o endpoint Google Token, fixa callback, valida tamanho/forma, não segue redirects e nunca devolve o segredo OAuth. A operação de configuração devolve somente o identificador público do cliente ao servidor autenticado.
4. Na Vercel, `PRODUCTIVITY_DRIVE_ENABLED=approved` habilita proxy e broker; no Web, `VITE_PRODUCTIVITY_ENABLED=approved` habilita a aba; a chave `sispro_drive_broker_enabled` no Vault começa falsa e bloqueia a função Edge em produção independentemente de ambiente e frontend. Para rollback, voltar a chave do Vault para falsa e retirar as flags no próximo build. Isso não altera os livros nem o Drive do PGM de Teste.

## Comportamento e preservação

- Somente depois do consentimento autorizado o app prepara uma pasta privada, com IDs pré-gerados e revisão no Vault para evitar divergência em concorrência. A preparação pode ser retomada se o provedor não confirmar a pasta.
- O primeiro lançamento do gabinete e competência reserva o livro em índice cifrado no Drive. Leituras e login não criam livros. Os lançamentos são cifrados/autenticados por gabinete e competência (AES-256-GCM); nomes e números não aparecem nos metadados do Drive. O Supabase não armazena lançamentos.
- Revisões são imutáveis e a criação concorrente pelo mesmo ID deve devolver 409. O consolidado limita-se aos gabinetes ativos da própria procuradoria e mostra totais, não linhas de outros gabinetes. Limites: 250 lançamentos, 50 por lote, até 12 gabinetes por consolidado e 1500 competências no índice, sujeito ao tamanho.
- Desvincular retira a conexão apenas deste módulo, sem apagar histórico, pasta, livros nem conceder ou revogar acessos em outros fluxos. Reconexão exige a mesma conta. A instituição deve definir retenção. Não mova ou apague os objetos manualmente.
- A candidata não comprova que exista uma conta institucional real vinculada ao módulo. Os testes usam credenciais sintéticas e não efetuam consentimento ou gravação no Drive real.
