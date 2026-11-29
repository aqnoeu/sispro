# Orientações do projeto

- Nome comercial: Sistema Procuradorias (por extenso).
- Para qualquer alteração de interface, leia [docs/IDENTIDADE-VISUAL.md](docs/IDENTIDADE-VISUAL.md) e siga a identidade aprovada.
- Rosa exclusivamente decorativo; não usar em ações ou estados. Verde, amarelo e vermelho exclusivamente funcionais.
- Preservar identificadores técnicos e dados locais; não introduzir Firebase nem publicar registros de usuários.
- Alterações da identidade oficial exigem aprovação expressa. Diferenciar documentação aprovada de conformidade visual efetivamente verificada.

- A prévia pública do GitHub Pages deve usar exclusivamente dados inventados em memória; nunca publicar dados reais, credenciais ou banco local. Preservar o build Windows independente.

- Preservar escolhas de navegação e regras de qualidade visual da seção 7 do manual. Verificar ícones, textos, botões e responsividade em ambos os perfis.

- Ao finalizar cada implementação, apresentar checklist do feito (distinguir código, testes e publicação) e pendências, com comando pronto de próximo passo. Atualizar docs/ROADMAP.md. Não afirmar integração real sem teste.

## Versionamento obrigatório

- Em toda atualização de código, configuração, banco ou funcionalidade destinada à versão oficial, incrementar a versão numérica de `package.json` antes do commit de publicação. Nunca republicar alterações usando o mesmo número.
- Usar versionamento semântico `MAJOR.MINOR.PATCH`: incrementar PATCH para correções e ajustes, MINOR para novas funcionalidades relevantes e MAJOR para mudanças incompatíveis. Não reduzir nem reutilizar versões publicadas.
- Manter a mesma versão de origem no site oficial, na prévia e no instalador Windows, incluindo metadados de atualização automática. Conferir se a interface exibe o número correto e se a release corresponde ao commit publicado.
- Registrar a versão e as alterações em `docs/ROADMAP.md`, informar o número ao responsável e distinguir deployment web, CI e release Windows efetivamente confirmados. Não declarar release publicada antes da verificação.

## Procuradoria de Teste na versão oficial
- A Procuradoria de Teste autenticada deve ter a mesma apresentação visual e os mesmos fluxos operacionais das demais procuradorias. Não inserir faixas, avisos permanentes de homologação ou elementos de demonstração no espaço de trabalho autenticado. Preservar a identificação institucional normal, o isolamento dos registros, as permissões e os avisos necessários em operações específicas. A prévia pública continua separada e identificada como demonstração.

- Cabeçalho autenticado: manter apenas identificação do usuário com menu Perfil, Configurações e Sair; botão de alternância CEO/PGM exclusivamente para perfis autorizados, representado por ícone. Não exibir indicador de armazenamento ou botão Sair permanente no cabeçalho.

- Recarregar a página autenticada deve preservar a sessão válida, perfil autorizado e rota atual. Revalidar autorização no servidor antes de restaurar; não armazenar senha, refresh token ou dados processuais para esse fim. Logout, expiração e revogação continuam válidos.


## Metodologia obrigatória — Lab antes da produção (web)
A partir desta etapa, todo trabalho web novo, inclusive correção pequena, deve começar em develop e seguir feature/* → develop → lab → main. Enquanto o Lab não estiver homologado, mantenha as entregas em desenvolvimento, sem publicar em produção por conta própria. A prévia pública existente permanece fictícia. Esta regra não altera o ciclo Windows, o instalador, o atualizador, as respectivas tags ou workflows. O PR 17 e demais trabalhos anteriores não serão reescritos; verificar e coordenar sua integração futura.

- Antes de editar, leia a versão mais recente de AGENTS.md em develop (mesmo trabalhando em branch antiga), IDENTIDADE-VISUAL.md, ROADMAP.md e docs/LAB-METODOLOGIA.md; consulte heads, PRs, CI e publicação oficial. Declare escopo, base e arquivos afetados; não faça force push, reset destrutivo, downgrade ou alterações em PR de outra conversa. Trabalhe em feature/<tema>-<identificador> exclusiva; registre conflitos e coordene antes de integrar.
- Abra PR para develop, valide testes proporcionais e dependências, confira SHA imediatamente antes de integrar. Para o Lab, integre por PR um candidato de develop identificado por SHA; preserve refinamentos e commits não aprovados e não faça merge direto em main. Mantenha o vercel.json preventivo na primeira versão de cada branch de trabalho; não dispare Vercel, Pages ou workflows de release manualmente fora de sua etapa e autorização.
- A interface do Lab deve reutilizar o código oficial; somente o título da aba do navegador deve ser Lab. Sem faixas, etiquetas, avisos permanentes ou rótulos experimentais; preserve avisos operacionais necessários. Mesmo login e dados autorizados após homologação; nunca credenciais/dados reais em repositório, bundle, fixture, log ou artefato. Não libere autenticação sensível em GitHub Pages público; escolha do host funcional ainda depende da aprovação e testes. Backend deve impor escopo, permissões, revogação e restrições de escrita independentemente do frontend. Não habilite assinatura ou protocolo judicial real.
- O comando **Aprovar Lab e publicar na versão oficial** (ou **Pode subir o Lab para o oficial**) autoriza iniciar a homologação web das alterações do Lab explicitamente aprovadas. Não significa publicar tudo indiscriminadamente: se o conjunto aprovado ou SHA visto pelo responsável for ambíguo, apresente a lista e solicite confirmação; aprovação visual não é aprovação do CI. Se houver commits novos, conflitos materiais, dependências não aprovadas ou falha, pare e não publique. Não confunda aprovação da etapa Lab com aprovação de produção.
- Antes de publicar, monte candidato a partir da main atual, selecione commits/PRs aprovados e dependências, sem arrastar alterações não aprovadas; compare a árvore e confira versão monotônica. Execute bateria completa no candidato integrado e confira equivalência da árvore a integrar. Não altere configurações, dados ou migrações sem autorização específica. O fluxo Windows existente é acionado por push a main e incremento de versão: não altere nem dispare seus mecanismos nesta etapa; antes de publicação web futura, identifique e resolva o efeito colateral com autorização explícita, sem prometer que Windows ficará intocado se o merge o acionar. Não contorne essa condição por deploy fora de main.
- Após aprovação expressa, CI completo e liberação dos portões, integrar candidato por PR a main com proteção contra SHA divergente. Confirmar deployment oficial READY/production, domínio e commit exato; distinguir código integrado, preview e produção. Não republicar em caso de limite ou downgrade; registrar pendência. Sincronizar develop/lab por integração não destrutiva, preservando trabalho não aprovado; atualizar ROADMAP.md e entregar evidências e botão da próxima ação.
- Regras técnicas globais (rulesets, checks, ambientes e configuração de integração Vercel) serão propostas e ativadas somente na etapa autorizada. Até lá esta é uma diretriz de trabalho, não um bloqueio tecnicamente obrigatório em main. Não alterar main para instalar esta diretriz agora.
