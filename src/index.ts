import "dotenv/config";
import express, { Request, Response } from "express";
import fs from "fs";
import path from "path";
import Handlebars from "handlebars";
import { createPlunkSender, PlunkSendError, type PlunkSendPayload } from "./lib/plunk";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const PORT = parseInt(process.env.PORT ?? "3000", 10);
const PLUNK_API_KEY = process.env.PLUNK_API_KEY ?? "";
const DRY_RUN = process.env.DRY_RUN === "true" || PLUNK_API_KEY === "";

const FROM_EMAIL = process.env.FROM_EMAIL ?? "no-reply@acme.com";
const FROM_NAME = process.env.FROM_NAME ?? "Acme";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface SendRequestBody {
  to: string;
  subject?: string;
  data?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Template loader — compiled once and cached
// ---------------------------------------------------------------------------
const TEMPLATE_PATH = path.resolve(__dirname, "../templates/email.hbs");
let _compiledTemplate: Handlebars.TemplateDelegate | null = null;

function getTemplate(): Handlebars.TemplateDelegate {
  if (!_compiledTemplate) {
    const source = fs.readFileSync(TEMPLATE_PATH, "utf-8");
    _compiledTemplate = Handlebars.compile(source);
  }
  return _compiledTemplate;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(email: unknown): email is string {
  return typeof email === "string" && EMAIL_RE.test(email);
}

// ---------------------------------------------------------------------------
// Express app
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json());

const plunkSender = createPlunkSender({ apiKey: PLUNK_API_KEY });

app.post("/send", async (req: Request<{}, {}, SendRequestBody>, res: Response) => {
  const { to, subject = "Test Email", data = {} } = req.body;

  // Validate recipient
  if (!isValidEmail(to)) {
    res.status(400).json({ error: "Invalid or missing `to` email address." });
    return;
  }

  // Compile HTML from Handlebars template
  let html: string;
  try {
    html = getTemplate()({ ...data, subject });
  } catch (err) {
    res.status(500).json({ error: "Template compilation failed.", detail: String(err) });
    return;
  }

  const payload: PlunkSendPayload = {
    to,
    subject,
    body: html,
    from: FROM_EMAIL,
    name: FROM_NAME,
    type: "html",
  };

  // DRY_RUN: log and return without calling Plunk
  if (DRY_RUN) {
    console.log("[DRY_RUN] Would send email with payload:");
    console.log(JSON.stringify({ ...payload, body: "<compiled HTML — truncated>" }, null, 2));
    console.log("[DRY_RUN] Compiled HTML:\n", html);
    res.status(200).json({ dryRun: true, message: "DRY_RUN mode — email not sent.", payload: { to, subject } });
    return;
  }

  // Real send via Plunk REST API
  try {
    const result = await plunkSender.send(payload);
    res.status(200).json({ success: true, messageId: result.id });
  } catch (err: unknown) {
    if (err instanceof PlunkSendError) {
      console.error("[ERROR] Plunk API error:", err.status, err.detail);
      res.status(502).json({ error: "Failed to send email via Plunk.", detail: err.detail });
      return;
    }

    const message = err instanceof Error ? err.message : String(err);
    console.error("[ERROR] Unexpected send error:", message);
    res.status(502).json({ error: "Failed to send email via Plunk.", detail: message });
  }
});

// Health check
app.get("/health", (_req, res) => res.json({ ok: true }));

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`DRY_RUN=${DRY_RUN}  |  PLUNK_API_KEY=${PLUNK_API_KEY ? "***set***" : "(empty)"}`);
  console.log(`FROM_EMAIL=${FROM_EMAIL}  |  FROM_NAME=${FROM_NAME}`);
});
