# poc-plunk-integration

Proof-of-concept: sending a Handlebars-templated email via [Plunk](https://useplunk.com) using Express + TypeScript.

---

## Project layout

```
poc-plunk-integration/
├── src/
│   ├── index.ts          # Express server + route orchestration
│   └── lib/
│       └── plunk.ts      # Plunk sender factory + error mapping
├── templates/
│   └── email.hbs         # Handlebars email template
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

---

## Quick start

### 1. Install dependencies

```sh
npm install
```

### 2. Create `.env`

```sh
cp .env.example .env
```

Edit `.env` and fill in your Plunk secret key (leave `PLUNK_API_KEY` empty to force DRY_RUN):

```env
PLUNK_API_KEY=sk_live_xxxxxxxxxxxxx
DRY_RUN=false
PORT=3000
FROM_EMAIL=no-reply@example.com
FROM_NAME=Acme
```

### 3. Run in DRY_RUN mode (no real email sent)

```sh
DRY_RUN=true npm start
```

or set `DRY_RUN=true` in `.env` and run:

```sh
npm start
```

### 4. Run with live Plunk sending

```sh
npm start
# or use ts-node-dev for hot-reload during development:
npm run dev
```

---

## Send flow architecture

- `src/index.ts` handles request validation, template rendering, DRY_RUN behavior, and response shaping.
- `src/lib/plunk.ts` encapsulates Plunk API dispatch via `createPlunkSender(config)`.
- Plunk non-2xx responses are normalized into a typed `PlunkSendError` with a consistent `detail` message.
- Route-level response contract remains the same:
  - success: `{ "success": true, "messageId": "..." }`
  - failure: `{ "error": "Failed to send email via Plunk.", "detail": "..." }`

---

## Manual test

### curl example

```sh
curl -X POST http://localhost:3000/send \
  -H "Content-Type: application/json" \
  -d '{"to":"recipient@example.com","subject":"Welcome","data":{"name":"Alice","link":"https://example.com/verify"}}'
```

### Expected response — DRY_RUN

```json
{
  "dryRun": true,
  "message": "DRY_RUN mode — email not sent.",
  "payload": {
    "to": "recipient@example.com",
    "subject": "Welcome"
  }
}
```

### Expected response — real send

```json
{
  "success": true,
  "messageId": "msg_xxxxxxxxxxxxxxxx"
}
```

### Health check

```sh
curl http://localhost:3000/health
# {"ok":true}
```

---

## Template variables (`templates/email.hbs`)

| Variable  | Description                              |
| --------- | ---------------------------------------- |
| `name`    | Recipient name (falls back to "there")   |
| `link`    | CTA button URL (button hidden if absent) |
| `subject` | Injected automatically from request      |

---

## Notes

- `DRY_RUN` is automatically `true` when `PLUNK_API_KEY` is empty.
- `FROM_EMAIL` and `FROM_NAME` are read from environment variables with safe defaults.
- The compiled Handlebars template is cached after first load.
- Never commit your `.env` file or expose `PLUNK_API_KEY` in logs.
