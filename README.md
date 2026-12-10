# Gestão Agropecuária

Sistema de gestão da propriedade rural: agricultura, pecuária, máquinas e financeiro.
Recriado em **React + Node.js** a partir do app de página única original (`index.html` + Supabase).

## Rodar localmente

Requisitos: **Node.js 22.13+** (testado no 26). Não é preciso instalar banco: o local usa o SQLite que já vem no Node.

```bash
npm install
cp api/.env.example api/.env   # no Windows: copy api\.env.example api\.env  (e troque o JWT_SECRET)
npm run dev                    # API em :3001 e web em http://localhost:5173
```

Dados de demonstração (com o `npm run dev` rodando, em outro terminal):

```bash
npm run seed -w api            # entra com demo@exemplo.com / demo12345
```

Outros comandos:

| Comando | O que faz |
|---|---|
| `npm test` | testes dos cálculos e validações (`shared/`) |
| `npm run smoke -w api` | teste de ponta a ponta da API (com a API rodando) |
| `npm run typecheck` | checagem de tipos dos 3 pacotes |
| `npm run build` e `npm start` | compila o frontend e serve tudo pela API em http://localhost:3001 |

## Estrutura

```
shared/   módulos (campos de cada cadastro), cálculos e validações, usados pelo front e pela API
api/      Express + autenticação (cookie JWT) + SQLite (node:sqlite) em api/data/local.db
web/      React + Vite: telas, formulários e tabelas gerados a partir de shared/sections.ts
```

- **Adicionar um campo ou módulo:** edite `shared/src/sections.ts`. O formulário, a tabela e a validação da API se atualizam sozinhos.
- **Regras de negócio:** `shared/src/calc.ts` e `shared/src/validate.ts` (cobertas por `calc.test.ts`). Entre elas: semente/adubo/NPK, custo de aplicação, custos automáticos, sc/ha, GMD, saldo de diesel e ponto de equilíbrio.
- **Efeitos automáticos na API** (`api/src/app.ts`): a cria viva entra no rebanho, a pesagem atualiza o peso do animal e a exclusão fica bloqueada enquanto houver registros vinculados.
- **Migração do app antigo:** em *Backup e relatório → Restaurar*, aceita o JSON `gestao-agropecuaria-v3-backup-*.json`. As referências por nome viram ids.

## Próximos passos (produção, gratuito)

- **Hospedagem:** Vercel (front + API Express no mesmo projeto).
- **Banco:** TiDB Cloud Starter (MySQL, maior cota gratuita) ou Neon (Postgres). Basta implementar a interface `store` de `api/src/db.ts` para o banco escolhido.
