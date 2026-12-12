# 01 — Criadores (DNA Editorial)

Cada arquivo `.md` desta pasta representa o DNA Editorial de um criador parceiro da Cosmo Alma TV.
O backend do Portal Egrégora (`src/lib/agents/vault-loader.ts`) lê estes arquivos automaticamente e faz merge com `condominos.perfil_editorial` no MySQL.

## Campos de Frontmatter Suportados
- `type: creator_dna`
- `condomino_id: "<uuid>"`
- `slug: "<slug-do-criador>"`
- `nome_programa: "<nome do programa>"`
- `nicho: "<nicho>"`
- `tom_de_voz: "<tom>"`
- `publico_alvo: "<público>"`
- `pilares: [...]`
- `linhas_vermelhas: [...]`
