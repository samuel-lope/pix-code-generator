# pix-code-generator

Cloudflare Worker que gera **PIX copia e cola (BR Code/EMV)** e o **QR Code em SVG (base64)** correspondente, seguindo o Manual de Padrões para Iniciação do Pix do Banco Central do Brasil.

- **Endpoint oficial:** `POST https://api.samuellopes.com.br/v2/pix`
- **Licença:** MIT
- **Versão:** 1.0.0

## Exemplo de requisição

```bash
curl --location 'https://api.samuellopes.com.br/v2/pix' \
  --header 'Content-Type: application/json' \
  --data-raw '{
    "pixKey": "sua-chave@exemplo.com.br",
    "description": "PAGAMENTO AVULSO",
    "merchantName": "FULANO DE TAL",
    "merchantCity": "BRASILIA",
    "amount": "10.50",
    "txid": "TESTE123",
    "qrECL": "Q",
    "qrCellSize": 8,
    "qrMargin": 2
  }'
```

## Resposta de sucesso (200)

```json
{
  "pixCopiaECola": "00020101021226...6304XXXX",
  "svgQrCode": "data:image/svg+xml;base64,PHN2ZyB..."
}
```

## Parâmetros

| Campo | Obrigatório | Formato / regras |
|---|---|---|
| `pixKey` | Sim | Chave PIX: ASCII sem espaços, até 77 caracteres. Formato validado quando detectável: e-mail, telefone `+55` + DDD + número, CPF/CNPJ (dígitos verificadores) ou chave aleatória (UUID) |
| `merchantName` | Sim | Nome do recebedor. Normalizado conforme o manual do BCB (sem acentos, maiúsculas, só `[A-Z0-9 ]`) e truncado em 25 caracteres |
| `merchantCity` | Sim | Cidade do recebedor. Mesma normalização, truncada em 15 caracteres |
| `amount` | Não | Valor positivo, até `999999999.99`. Aceita `"10.50"` ou `"10,50"` (vírgula é normalizada). Omitido = QR sem valor fixo |
| `description` | Não | Descrição da cobrança (ASCII visível). Deve caber no campo 26 do BR Code (máx. 99 caracteres no total) |
| `txid` | Não | Apenas letras e números, até 25 caracteres. Vazio/ausente = `***` (QR estático) |
| `qrECL` | Não | Nível de correção de erro do QR: `L`, `M`, `Q` (padrão) ou `H` |
| `qrCellSize` | Não | Inteiro de 1 a 40 (padrão 4) |
| `qrMargin` | Não | Inteiro de 0 a 16 (padrão 4) |

### Campo 01 (Point of Initiation Method)

O payload inclui o campo `01`: `11` para QR estático reutilizável (txid `***`) e `12` quando um `txid` específico é informado, conforme o manual do BR Code.

## Erros

| Status | Significado |
|---|---|
| `400` | Erro de validação (campo ausente, formato inválido, valor fora das regras) — a mensagem indica o campo |
| `405` | Método diferente de `POST`/`OPTIONS` |
| `413` | Corpo maior que 4 KB |
| `415` | `Content-Type` diferente de `application/json` |
| `429` | Rate limit excedido (60 requisições/minuto por IP) |
| `500` | Erro interno (mensagem genérica; detalhes ficam só no log do servidor) |

## Limites e segurança

- Endpoint público, sem autenticação, com **rate limiting nativo do Workers (60 req/min/IP)**
- Corpo limitado a 4 KB; respostas com `Cache-Control: no-store` e `X-Content-Type-Options: nosniff`
- CORS aberto (`*`) para uso a partir de páginas web

## Rodar localmente

```bash
npm install
npm run dev     # wrangler dev
npm test        # suíte de testes (node --test)
```

## Deploy

```bash
npm run deploy  # wrangler deploy
```

A configuração fica em `wrangler.jsonc` (nome `pix-code-api`, rota `api.samuellopes.com.br/v2/*`, binding de rate limiting `PIX_RATE_LIMITER`).

## Estrutura

- `src/worker.js` — Worker completo. A biblioteca de QR Code (`qrcode-generator` **1.4.4**, de Kazuhiko Arase, licença MIT) está vendorizada no próprio arquivo, na seção delimitada por comentários, com origem registrada no cabeçalho da seção
- `test/worker.test.js` — testes end-to-end do handler, com verificação independente de TLV e CRC16
- `exemplos/` — páginas HTML de exemplo que chamam o endpoint oficial

## Notas de release — v1.0.0 (aguardando merge e deploy)

Ver `CHANGELOG.md`.
