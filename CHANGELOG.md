# Changelog

## v1.0.0 — notas de release (aguardando merge + deploy; ainda NÃO publicada)

Primeira versão estável. Produção continua na versão anterior até o merge deste PR e um deploy explícito.

### Segurança (Fase 1)
- `.gitignore` padrão de Workers
- Chave de exemplo do README substituída por `sua-chave@exemplo.com.br` (fictícia)
- Headers `X-Content-Type-Options: nosniff` e `Cache-Control: no-store` em todas as respostas
- Erros de validação retornam 400 com mensagem própria; erro 500 genérico, sem vazar `error.message`
- Limites de entrada: corpo ≤ 4 KB, `Content-Type: application/json` obrigatório, método ≠ POST/OPTIONS → 405
- Rate limiting nativo do Workers: binding `PIX_RATE_LIMITER`, 60 req/min/IP (config em `wrangler.jsonc`; código degrada com elegância se o binding não existir)

### Correções BR Code (Fase 2)
- Normalização BCB de nome/cidade (NFD, sem diacríticos, maiúsculas, `[A-Z0-9 ]`, truncagem 25/15 antes de lengths/CRC) — nomes com acento ("São Paulo", "José") geravam payload inválido
- `amount` validado: regex, > 0, teto de 999999999.99; vírgula brasileira aceita e normalizada (`10,50` → `10.50`); `NaN`/negativo/zero → 400
- `pixKey` validada: ASCII sem espaços, ≤ 77; formato checado quando detectável (e-mail, telefone +55, CPF/CNPJ com DV, UUID)
- `formatField` defensivo: campo > 99 caracteres vira erro de validação, nunca length de 3 dígitos
- **Campo `01` (Point of Initiation Method) adicionado:** `11` (estático) / `12` (txid específico). ⚠️ Isso muda TODOS os payloads gerados (e o CRC), por desenho — payloads válidos anteriores diferem apenas por esse campo e pelo CRC recalculado (verificado byte a byte nos testes)
- `txid` vazio/ausente → `***`; tipos de todos os campos checados (tipo errado → 400, não 500)
- Parâmetros do QR validados (ECL ∈ {L,M,Q,H}, `qrCellSize` 1–40, `qrMargin` 0–16); função morta `base64EncodeUnicode` agora é usada pelo handler

### Qualidade (Fase 3)
- `package.json` com wrangler versionado como devDependency e scripts `dev`/`deploy`/`test`; biblioteca `qrcode-generator` 1.4.4 mantida vendorizada, com versão e origem registradas
- Suíte de testes (`node --test`) cobrindo todos os casos de falha da revisão + vetores BR Code com TLV/CRC verificados de forma independente
- CI no GitHub Actions: testes + `wrangler deploy --dry-run` em PRs, permissões mínimas, actions pinadas por major
- Removido `src/old_versions/` (histórico permanece em tags/commits)
- Dependabot para GitHub Actions e npm

### Vitrine (Fase 4)
- README reescrito (endpoint oficial, parâmetros, erros, limites, como rodar/deployar)
- Exemplos apontando para o endpoint oficial, com escape de HTML no template de impressão
- Metadados do repositório atualizados (homepage e topics)

### Não incluído (decisões registradas)
- Sem API key obrigatória (S-G): endpoint segue público com rate limiting
- Sem migração para TypeScript (Q-F)
- Sem branch protection nova (V-E) e sem arquivar `worker-api-pix` (Fase 5 = 5-A, manter standalone)
