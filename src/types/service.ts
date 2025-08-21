// Shared service-layer option types moved out of whatsapp.service.ts to reduce coupling
export interface SendMessageOptions {
  sessionId?: string | undefined;
  correlationId?: string | undefined;
  templateId?: string | undefined;
  templateVariables?: Record<string, string> | undefined;
  parentMessageId?: string | undefined; // for retry linkage
}

export interface CreateSessionOptions {
  sessionId?: string;
  webhookUrl?: string;
  metadata?: Record<string, unknown>;
}

// Internal context shape passed to extracted service helper modules
export interface ServiceContext {
  logger: { info: (...a: unknown[]) => void; error: (err: unknown, meta?: Record<string, unknown>) => void; warn: (...a: unknown[]) => void; debug: (...a: unknown[]) => void };
  config: Record<string, unknown>;
  clients: Map<string, unknown>;
  emit: (event: string, payload: unknown) => boolean;
}

export interface RetryResultSummary {
  processed: number;
  durationMs: number;
}
