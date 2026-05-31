const PLUNK_SEND_URL = "https://next-api.useplunk.com/v1/send";

export interface PlunkSenderConfig {
  apiKey: string;
  endpoint?: string;
}

export interface PlunkSendPayload {
  to: string;
  subject: string;
  body: string;
  from: string;
  name: string;
  type: "html";
}

export interface PlunkSendResult {
  id: string | null;
}

export interface PlunkErrorInfo {
  status: number;
  statusText: string;
  detail: string;
  responseBody?: unknown;
}

export class PlunkSendError extends Error {
  readonly status: number;
  readonly statusText: string;
  readonly detail: string;
  readonly responseBody?: unknown;

  constructor(info: PlunkErrorInfo) {
    super(info.detail);
    this.name = "PlunkSendError";
    this.status = info.status;
    this.statusText = info.statusText;
    this.detail = info.detail;
    this.responseBody = info.responseBody;
  }
}

interface PlunkSender {
  send(payload: PlunkSendPayload): Promise<PlunkSendResult>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractErrorDetail(body: unknown, fallback: string): string {
  if (!isRecord(body)) {
    return fallback;
  }

  const candidates: unknown[] = [body.message, body.error, body.detail];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate;
    }
  }

  if (Array.isArray(body.errors) && body.errors.length > 0) {
    const firstError = body.errors[0];
    if (typeof firstError === "string" && firstError.trim().length > 0) {
      return firstError;
    }
    if (isRecord(firstError) && typeof firstError.message === "string" && firstError.message.trim().length > 0) {
      return firstError.message;
    }
  }

  return JSON.stringify(body);
}

async function readResponseBody(response: Response): Promise<unknown> {
  const rawText = await response.text();
  if (rawText.trim().length === 0) {
    return null;
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    return rawText;
  }
}

function getMessageId(body: unknown): string | null {
  if (!isRecord(body)) {
    return null;
  }

  const id = body.id;
  if (typeof id === "string" && id.trim().length > 0) {
    return id;
  }

  const messageId = body.messageId;
  if (typeof messageId === "string" && messageId.trim().length > 0) {
    return messageId;
  }

  return null;
}

export function createPlunkSender(config: PlunkSenderConfig): PlunkSender {
  const endpoint = config.endpoint ?? PLUNK_SEND_URL;

  return {
    async send(payload: PlunkSendPayload): Promise<PlunkSendResult> {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
      } catch (err: unknown) {
        const detail = err instanceof Error ? err.message : String(err);
        throw new PlunkSendError({
          status: 0,
          statusText: "NETWORK_ERROR",
          detail: `Plunk request failed: ${detail}`,
        });
      }

      const responseBody = await readResponseBody(response);

      if (!response.ok) {
        throw new PlunkSendError({
          status: response.status,
          statusText: response.statusText,
          detail: extractErrorDetail(responseBody, response.statusText),
          responseBody,
        });
      }

      return { id: getMessageId(responseBody) };
    },
  };
}
