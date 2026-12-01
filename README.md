# Projeto PIX GC

Sistema simplificado de pagamentos instantâneos PIX desenvolvido para a disciplina de Gerência de Configuração.

## Arquitetura e Estrutura do Repositório

O projeto é organizado no padrão monorepo com separação clara de responsabilidades:

```
projeto-pix-gc/
├── backend/                  # API REST em NestJS com TypeScript e Prisma ORM
│   ├── src/
│   │   ├── auth/             # Autenticação JWT e proteção de rotas
│   │   ├── conta/            # Gestão de contas correntes, saldos e extratos
│   │   ├── usuarios/         # Cadastro e perfis de usuários
│   │   ├── pix-key/          # Gestão de chaves PIX (CPF, e-mail, telefone, aleatória)
│   │   ├── pix-transferencia/# Transferência instantânea com transações atômicas
│   │   ├── pix-recebimento/  # Recebimento de transferências e QR Code
│   │   ├── pix-agendado/     # Agendamentos e execução periódica via cron job
│   │   ├── relatorios/       # Relatórios gerenciais e auditoria
│   │   ├── notificacao/      # Eventos de notificação pós-transação
│   │   ├── prisma/           # Cliente e conexão com banco de dados
│   │   └── common/           # Enums, guards e utilitários globais
│   ├── prisma/               # Schema e migrações do PostgreSQL
│   └── test/                 # Testes unitários e de integração
├── frontend/                 # Interface Web moderna em Next.js e Tailwind CSS
│   ├── app/                  # Rotas do App Router ((auth), (dashboard), admin)
│   └── src/                  # Componentes de interface, contextos e cliente HTTP
├── monitoring/               # Stack de observabilidade (Grafana, Prometheus e Node Exporter)
├── docker-compose.yml        # Orquestração local dos serviços e banco de dados
└── .env.example              # Modelo padronizado de variáveis de ambiente
```

## Estrutura do Banco de Dados

O banco de dados utiliza **PostgreSQL** gerenciado via **Prisma ORM** ([backend/prisma/schema.prisma](backend/prisma/schema.prisma)) e é composto por **7 tabelas** principais:

```mermaid
erDiagram
  Usuario ||--o{ UsuarioConta : "possui vínculo"
  Conta ||--o{ UsuarioConta : "possui membros"
  Conta ||--o{ ChavePix : "possui chaves"
  Usuario ||--o{ ContatoPix : "salva contatos"
  Usuario ||--o{ LogAtividade : "registra auditoria"
  Conta ||--o{ TransacaoPix : "origem (ContaOrigem)"
  Conta ||--o{ TransacaoPix : "destino (ContaDestino)"
  Usuario ||--o{ TransacaoPix : "solicita"
  TransacaoPix |o--o| TransacaoPix : "estorno (1:1)"
```

### 1. `Usuario`
Armazena os dados cadastrais, credenciais de acesso, papel institucional e preferências de notificação dos usuários.

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `usuarioId` | `String` (UUID) | `PK`, `@default(uuid())` | Identificador único do usuário. |
| `cpfCnpj` | `String` | `UNIQUE`, `NOT NULL` | CPF (11 dígitos) ou CNPJ (14 dígitos). |
| `nomeCompleto` | `String` | `NOT NULL` | Nome completo do usuário. |
| `email` | `String` | `UNIQUE`, `NOT NULL` | E-mail de login e contato. |
| `telefone` | `String` | `NULLABLE` | Telefone com DDD (obrigatório e único no cadastro/edição pela API). |
| `status` | `String` | `@default("ATIVO")` | Situação cadastral (`ATIVO`, `INATIVO`, `BLOQUEADO`). |
| `papelSistema` | `String` | `@default("USUARIO")` | Papel global no sistema (`USUARIO` ou `ADMIN`). |
| `dataCriacao` | `DateTime` | `@default(now())` | Data/hora de criação do registro. |
| `dataAtualizacao` | `DateTime` | `@updatedAt` | Data/hora da última atualização. |
| `senha` | `String` | `NOT NULL` | Hash `bcrypt` da senha do usuário. |
| `receberSms` | `Boolean` | `@default(false)` | Preferência de notificação via SMS. |
| `receberEmail` | `Boolean` | `@default(false)` | Preferência de notificação via E-mail. |
| `receberPush` | `Boolean` | `@default(false)` | Preferência de notificação via Push. |

### 2. `Conta`
Representa as contas correntes bancárias, saldos e limites diários PIX.

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `contaId` | `String` (UUID) | `PK`, `@default(uuid())` | Identificador único da conta bancária. |
| `agencia` | `String` | `NOT NULL` | Código da agência bancária (ex.: `0001`). |
| `numeroConta` | `String` | `UNIQUE`, `NOT NULL` | Número da conta corrente com dígito verificador. |
| `saldo` | `Decimal(10, 2)` | `@default(0.00)` | Saldo disponível em conta. |
| `limiteDiarioPix` | `Decimal(10, 2)` | `@default(1000.00)` | Limite diário configurado para envio de PIX. |
| `status` | `String` | `@default("ATIVA")` | Situação da conta (`ATIVA`, `INATIVA`, `BLOQUEADA`). |
| `dataCriacao` | `DateTime` | `@default(now())` | Data/hora de abertura da conta. |
| `dataAtualizacao` | `DateTime` | `@updatedAt` | Data/hora da última atualização. |

### 3. `UsuarioConta`
Tabela associativa (N:N) que vincula usuários às contas bancárias e define seu papel de permissão (co-titularidade).

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `usuarioId` | `String` (UUID) | `PK`, `FK -> Usuario.usuarioId` | Usuário vinculado à conta. |
| `contaId` | `String` (UUID) | `PK`, `FK -> Conta.contaId` | Conta bancária vinculada. |
| `papel` | `String` | `NOT NULL` | Nível de acesso na conta (`TITULAR`, `OPERADOR`, `DEPENDENTE`). |

### 4. `ChavePix`
Armazena as chaves PIX associadas às contas bancárias (limite de 5 chaves ativas por conta).

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `chaveId` | `String` (UUID) | `PK`, `@default(uuid())` | Identificador único da chave PIX. |
| `tipoChave` | `String` | `NOT NULL` | Tipo da chave (`CPF`, `CNPJ`, `EMAIL`, `TELEFONE`, `ALEATORIA`). |
| `valorChave` | `String` | `UNIQUE`, `NOT NULL` | Valor único da chave cadastrada. |
| `status` | `String` | `@default("ATIVA")` | Estado da chave (`ATIVA`, `SUSPENSA`, `INATIVA`). |
| `dataCriacao` | `DateTime` | `@default(now())` | Data/hora de criação/reativação da chave. |
| `contaId` | `String` (UUID) | `FK -> Conta.contaId` | Conta bancária dona da chave PIX. |

### 5. `ContatoPix`
Agenda de contatos PIX favoritos salvos pelo titular da conta.

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `contatoId` | `String` (UUID) | `PK`, `@default(uuid())` | Identificador único do contato salvo. |
| `nomeContato` | `String` | `NOT NULL` | Nome/apelido do destinatário salvo. |
| `chavePix` | `String` | `NOT NULL` | Valor da chave PIX do contato. |
| `tipoChave` | `String` | `NOT NULL` | Tipo da chave PIX do contato. |
| `usuarioId` | `String` (UUID) | `FK -> Usuario.usuarioId` | Usuário proprietário do contato na agenda. |

### 6. `TransacaoPix`
Registra todas as movimentações financeiras PIX (transferências imediatas, agendamentos, estornos e recebimentos simulados). Possui índice composto `@@index([status, dataAgendamento])` para acelerar a execução do agendador.

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `transacaoId` | `String` (UUID) | `PK`, `@default(uuid())` | Identificador único da transação. |
| `chavePixUtilizada` | `String` | `NULLABLE` | Chave PIX usada na transferência ou recebimento. |
| `valor` | `Decimal(10, 2)` | `NOT NULL` | Valor monetário da operação. |
| `tipoOperacao` | `String` | `NOT NULL` | Tipo da operação (`TRANSFERENCIA_SAIDA`, `RECEBIMENTO_SIMULADO`, `ESTORNO`). |
| `status` | `String` | `NOT NULL` | Status (`EFETIVADA`, `PENDENTE`, `CANCELADA`, `FALHA`). |
| `latitude` | `Float` | `NULLABLE` | Latitude registrada no momento da transferência (opcional). |
| `longitude` | `Float` | `NULLABLE` | Longitude registrada no momento da transferência (opcional). |
| `dataAgendamento` | `DateTime` | `NULLABLE` | Data/hora programada para PIX agendado. |
| `dataEfetivacao` | `DateTime` | `NULLABLE` | Data/hora em que o débito/crédito foi efetivado. |
| `transacaoExternaId` | `String` | `UNIQUE`, `NULLABLE` | Chave de idempotência para recebimentos externos/simulados. |
| `transacaoEstornoId` | `String` (UUID) | `UNIQUE`, `FK -> TransacaoPix.transacaoId`, `NULLABLE` | Referência 1:1 para a transação de estorno vinculada. |
| `motivoEstorno` | `String` | `NULLABLE` | Justificativa opcional informada na devolução do PIX. |
| `contaOrigemId` | `String` (UUID) | `FK -> Conta.contaId`, `NULLABLE` | Conta pagadora da transação. |
| `contaDestinoId` | `String` (UUID) | `FK -> Conta.contaId`, `NULLABLE` | Conta recebedora da transação. |
| `usuarioSolicitanteId` | `String` (UUID) | `FK -> Usuario.usuarioId` (`ON DELETE SET NULL`), `NULLABLE` | Usuário autenticado que solicitou a operação. |

### 7. `LogAtividade`
Trilha de auditoria e segurança das ações realizadas pelos usuários e administradores.

| Atributo | Tipo | Restrições / Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `logId` | `String` (UUID) | `PK`, `@default(uuid())` | Identificador único do registro de log. |
| `acao` | `String` | `NOT NULL` | Descrição da ação registrada (ex.: `TRANSFERENCIA PIX`, `ESTORNO_PIX`, `BLOQUEIO_POR_FRAUDE`, `TENTATIVA_LOGIN_FALHA`). |
| `dataHora` | `DateTime` | `@default(now())` | Data/hora da ocorrência do evento. |
| `usuarioId` | `String` (UUID) | `FK -> Usuario.usuarioId` | Usuário associado ao evento de auditoria. |

## Pré-requisitos

* Docker e Docker Compose instalados
* Node.js v20+ (opcional para desenvolvimento local fora do container)

## Como Executar a Aplicação

1. Copie o arquivo de variáveis de ambiente para a raiz ou utilize os valores padrão:
   ```bash
   cp .env.example .env
   ```

2. Suba todos os serviços via Docker Compose:
   ```bash
   docker compose up -d --build
   ```

3. Acesse os serviços no navegador (local):
   * **Frontend (UruBank):** [http://localhost:3000](http://localhost:3000)
   * **Painel Administrativo:** [http://localhost:3000/admin](http://localhost:3000/admin)
   * **Backend API:** [http://localhost:3333](http://localhost:3333)
   * **Documentação Swagger:** [http://localhost:3333/docs](http://localhost:3333/docs)
   * **Prisma Studio (Banco de Dados Visual):** [http://localhost:5555](http://localhost:5555)
   * **PostgreSQL:** `localhost:5432` (banco: `pix_db`, usuário: `pix_user`)

### Ambiente em Produção (VPS)
* **Frontend (UruBank):** [http://137.131.151.55:3000](http://137.131.151.55:3000)
* **Painel Administrativo:** [http://137.131.151.55:3000/admin](http://137.131.151.55:3000/admin)
* **Backend API / Swagger:** [http://137.131.151.55:3333/docs](http://137.131.151.55:3333/docs)
* **Grafana (Monitoramento):** [http://137.131.151.55:13001](http://137.131.151.55:13001)

## Monitoramento (Grafana e Prometheus)

A stack de observabilidade roda de forma independente em [monitoring/compose.yml](monitoring/compose.yml) (para não ser reiniciada durante deploys da aplicação) e coleta métricas do backend (`127.0.0.1:9464`), do host (`node-exporter` em `127.0.0.1:9100`) e do próprio Prometheus (`127.0.0.1:19090`).

### Executar localmente (Linux)
Com a aplicação principal já rodando (`docker compose up -d --build`), defina uma senha para o Grafana e inicie a stack:

```bash
export GRAFANA_ADMIN_PASSWORD='defina-uma-senha-forte'
export GRAFANA_ROOT_URL='http://localhost:13001/'
docker compose -p pix-monitoring -f monitoring/compose.yml up -d
```

* **Grafana (Dashboards PIX e infraestrutura):** [http://localhost:13001](http://localhost:13001)
  * **Usuário padrão:** `admin` (ou o valor de `GRAFANA_ADMIN_USER`)
  * **Senha:** valor definido em `GRAFANA_ADMIN_PASSWORD` *(aplicada apenas na primeira criação do volume `grafana_data`)*
* **Prometheus (Targets):** [http://localhost:19090/targets](http://localhost:19090/targets)

### Acessar o Grafana na VPS
Na pasta do projeto na VPS, configure a senha e o endereço público antes de subir a stack:

```bash
export GRAFANA_ADMIN_PASSWORD='defina-uma-senha-forte'
export GRAFANA_ROOT_URL='http://137.131.151.55:13001/'
docker compose -p pix-monitoring -f monitoring/compose.yml up -d
```

* **Acesso direto no navegador:** [http://137.131.151.55:13001](http://137.131.151.55:13001) *(com a porta TCP `13001` liberada no firewall da VPS; para uso permanente, prefira HTTPS via proxy reverso).*
* **Não exponha** as portas internas de métricas (`19090`, `9100` e `9464`).
* Para parar o monitoramento sem perder os dados, execute `docker compose -p pix-monitoring -f monitoring/compose.yml down` (evite `down -v`).
* Mais detalhes sobre os painéis e métricas PIX estão em [monitoring/README.md](monitoring/README.md).

## Comandos Úteis

### Visualizar Banco de Dados (Prisma Studio)
* **Via Docker (ativo por padrão):** [http://localhost:5555](http://localhost:5555)
* **Via terminal local (host):**
  ```bash
  cd backend && npm run prisma:studio
  ```

### Ver logs dos containers
```bash
docker compose logs -f backend
docker compose logs -f frontend
```

### Executar testes automatizados (Backend)
```bash
docker exec -it pix_backend npm test
```

Para executar as suítes de integração, use um PostgreSQL **exclusivo para testes**
cujo usuário possa criar e remover schemas. Na pasta `backend`, configure
`PIX_TEST_DATABASE_URL` e execute `npm run test:pix-agendado` e
`npm run test:soa3`. Os testes criam schemas isolados e os removem ao terminar.

### Autenticação e acesso administrativo

As operações de conta e de perfil exigem token JWT; o usuário só pode acessar
seus próprios dados e as contas das quais é titular. As rotas administrativas
exigem também o papel `ADMIN` no campo `Usuario.papelSistema`, consultado no
banco a cada requisição. Nenhum cadastro recebe esse papel automaticamente.
Para autorizar um administrador, um operador do banco deve atualizar esse campo
para `ADMIN` no registro do usuário correspondente; para revogar, use `USUARIO`.
O cabeçalho `x-user-role` não concede acesso.

A migration `20261115000000_papel_sistema` adiciona esse campo com valor padrão
`USUARIO`. Para bancos gerenciados por migrations, aplique
`npx prisma migrate deploy` na pasta `backend`. Bancos existentes criados com
`prisma db push` podem precisar de uma linha de base de migrations antes de
utilizar `migrate deploy`; não recrie nem descarte seus dados para essa transição.

Configure `JWT_SECRET` com um segredo próprio no ambiente de execução. Em
`NODE_ENV=production`, o backend não inicia se essa variável estiver ausente.
O Docker Compose usa o valor do `.env`, ou uma chave de desenvolvimento se ele
não for informado.

### Executar validação de código (Linter)
```bash
docker exec -it pix_backend npm run lint
docker exec -it pix_frontend npm run lint
```

### Parar os serviços
```bash
docker compose down
```

### Cotitulares e migrações

Titulares podem adicionar diretamente usuários ativos como cotitulares na página de perfil. A consulta de chaves exige autenticação e é limitada a 30 por minuto por usuário, em memória por instância.

O backend usa `prisma migrate deploy` na inicialização. Para um banco novo, as migrações são aplicadas automaticamente. Para um banco existente criado com `db push`, faça backup e compare seu esquema com as migrações antes de usar `prisma migrate resolve --applied` para estabelecer uma linha de base; não marque migrações como aplicadas sem confirmar que seus efeitos estão presentes. Depois aplique as migrações pendentes com `npx prisma migrate deploy`. Não descarte dados para resolver divergências.

Revise os administradores existentes antes de disponibilizar o sistema, especialmente o usuário `admin@pixgc.com` que versões anteriores podiam criar automaticamente. Revogue acessos indevidos e troque senhas conhecidas.
