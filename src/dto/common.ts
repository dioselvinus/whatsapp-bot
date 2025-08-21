export interface WebhookEventDto {
  type: string;
  timestamp: string;
  sessionId: string;
  correlationId?: string;
  data: Record<string, unknown>;
}
