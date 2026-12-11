# Integrare — Gestão & inteligência agropecuária

*O campo conectado. A gestão simplificada.* Sistema de gestão da propriedade rural: agricultura, pecuária, máquinas e financeiro.
Recriado em **React (frontend) + Node.js (backend)** a partir do app de página única original.

```
backend/    API Node.js (Express) + banco + regras de negócio
frontend/   Interface React (Vite)
```

Requisito: **Node.js 22.13+** (testado no 26). O banco local é o SQLite que já vem no Node, então não precisa instalar nada.

## Rodar

### Backend (API em http://localhost:3001)

```bash
cd backend
npm install
cp .env.example .env      # Windows: copy .env.example .env  (troque o JWT_SECRET)
npm run dev
```

### Frontend (http://localhost:5173)

Em outro terminal:

```bash
cd frontend
npm install
npm run dev
```

O frontend repassa as chamadas `/api` para `http://localhost:3001`. Para usar outra API, defina `VITE_API_URL`.

### Os dois de uma vez (atalho)

Na raiz: `npm install` instala as duas pastas, e `npm run dev` sobe as duas.

### Dados de demonstração

Com o backend rodando: `cd backend && npm run seed`. Depois, entre com `demo@exemplo.com` / `demo12345`.

## Comandos

| Pasta | Comando | O que faz |
|---|---|---|
| backend | `npm test` | testes dos cálculos e validações |
| backend | `npm run smoke` | teste de ponta a ponta da API (com ela rodando) |
| backend | `npm run typecheck` | checagem de tipos |
| frontend | `npm run build` | gera `frontend/dist` |
| backend | `npm start` | serve a API e, se existir, o `frontend/dist` em http://localhost:3001 |

## Organização

**backend/**
- `src/app.ts`: rotas (auth, propriedades, registros, backup) e efeitos automáticos. A cria viva entra no rebanho, a pesagem atualiza o peso do animal e a exclusão fica bloqueada enquanto houver vínculos.
- `src/db.ts`: acesso ao banco. Com `DATABASE_URL=mysql://...` no `backend/.env`, usa o TiDB Cloud (ou qualquer MySQL); sem ela, usa o SQLite em `backend/data/local.db`. As tabelas são criadas sozinhas na primeira execução.
- `src/auth.ts`: sessão por cookie JWT.
- `src/shared/`: definição dos módulos (`sections.ts`), cálculos (`calc.ts`) e validações (`validate.ts`). O frontend importa esta pasta como `@agro/shared`, para mostrar os mesmos cálculos e erros antes de enviar.

**frontend/**
- `src/pages/`: telas (visão geral, talhões com mapa/KML, rebanho, resultados, custos, safras, backup).
- `src/components/`: formulário e tabela genéricos, gerados a partir de `sections.ts`, e gráficos SVG.

Para adicionar um campo ou um módulo, edite `backend/src/shared/sections.ts`. O formulário, a tabela e a validação da API se atualizam sozinhos.

**Migração do app antigo:** em *Backup e relatório → Restaurar*, o sistema aceita o JSON `gestao-agropecuaria-v3-backup-*.json`.

## Produção (gratuito, próximo passo)

- **Frontend:** Vercel (estático).
- **Backend:** Vercel Functions ou Render.
- **Banco:** TiDB Cloud Starter (MySQL, maior cota gratuita), já suportado.

### Usando o TiDB Cloud

1. Crie um cluster **Starter** em https://tidbcloud.com.
2. Em **Connect**, gere a senha e copie a connection string.
3. No **SQL Editor** do cluster, rode `CREATE DATABASE integrare;`.
4. No `backend/.env`, adicione `DATABASE_URL=mysql://USUARIO.root:SENHA@gateway01....tidbcloud.com:4000/integrare`.
5. Reinicie o `npm run dev`. O terminal mostra `Banco: TiDB/MySQL`.

A conexão usa TLS. O banco começa vazio: para trazer os dados do SQLite, exporte em *Backup e relatório* antes da troca e restaure depois.
