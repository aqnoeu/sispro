# Escritório de advocacia no Sispro

Na área **CEO → Instituições → Nova instituição**, o tipo pode ser Procuradoria municipal, Procuradoria estadual, Escritório de advocacia ou Outra instituição. Cadastros existentes não são convertidos. Um escritório novo recebe **Equipe do escritório**, com cofres institucional e de equipe vazios se a etapa MNI já estiver instalada.

Em **Novo usuário**, vincule primeiro o **Titular do escritório**. O cargo de sistema reutiliza o PGM: nível 3 nas mecânicas institucionais instaladas e acesso à triagem e distribuição da própria instituição, sem perfil de CEO. Os demais cargos são **Assessor** e **Estagiário**, vinculados à mesma equipe. O assessor começa com acesso operacional de leitura e edição em Prazos/Minutas; o estagiário, com leitura operacional. Nenhum dos dois herda a distribuição nem a administração da plataforma. As permissões reais continuam sendo verificadas no servidor.

Essa revisão mantém o vínculo das contas na administração existente; não cria cadastro aberto nem dá ao titular acesso à administração geral do Sispro. Credenciais judiciais continuam individuais. Criar a instituição não habilita aviso automático, tribunal, protocolo nem ciência.

Migração candidata: `docs/sql/institution-law-offices.sql`, após as migrações de identidade, papéis, permissões PGM e MNI da candidata. O cadastro de escritórios não exige configuração do PJe. A regressão SQL valida o isolamento entre instituições, a provisão vazia, as permissões do titular e as restrições dos subordinados. O cenário de navegador roda com `TEST_LAW_OFFICE=yes` sobre a candidata, usando somente dados fictícios.
