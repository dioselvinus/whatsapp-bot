import { Client } from 'whatsapp-web.js';
import { createMessage, saveMessage, updateMessageById } from '../../repositories/message.repository';
import { MessageAck, MessageError, MessageStatus, PrivateMessage, WebhookEventType } from '../../types';
import { detectAndRedactSensitive } from '../../utils/sensitivity';
import { SendMessageOptions } from '../../types/service';
import { Logger } from '../../utils/logger';
import { resolveTemplateContent } from './template-resolver';
import type { AppConfig } from '../../types';

// Helper function to convert WhatsApp Web.js acknowledgment values to our enum
const convertAckToNumber = (ack: unknown): MessageAck => {
  if (typeof ack === 'number') return ack as MessageAck;
  if (typeof ack === 'string') {
    switch (ack) {
      case 'ACK_ERROR': return MessageAck.ACK_ERROR;
      case 'ACK_PENDING': return MessageAck.ACK_PENDING;
      case 'ACK_SERVER': return MessageAck.ACK_SERVER;
      case 'ACK_DEVICE': return MessageAck.ACK_DEVICE;
      case 'ACK_READ': return MessageAck.ACK_READ;
      case 'ACK_PLAYED': return MessageAck.ACK_PLAYED;
      default: return MessageAck.ACK_PENDING;
    }
  }
  return MessageAck.ACK_PENDING;
};

export interface MessageSenderDeps {
  logger: Logger;
  emit: (event: string, payload: unknown) => boolean;
  getClient: (sessionId: string) => Client | undefined;
  getAvailableSessionId: () => Promise<string | null>;
  config: AppConfig;
}

export class MessageSender {
  private logger: Logger;
  private emit: (event: string, payload: unknown) => boolean;
  private getClientFn: (sessionId: string) => Client | undefined;
  private getAvailableSessionId: () => Promise<string | null>;
  // config removed; not used by current sender implementation

  constructor(deps: MessageSenderDeps) {
    this.logger = deps.logger;
    this.emit = deps.emit;
    this.getClientFn = deps.getClient;
    this.getAvailableSessionId = deps.getAvailableSessionId;
  }

  async send(to: string, text: string, options: SendMessageOptions = {}): Promise<PrivateMessage> {
    if (!to.includes('@c.us')) throw new Error('Invalid recipient format');

    const sessionId = options.sessionId || await this.getAvailableSessionId();
    if (!sessionId) throw new Error('No available session');

    // Lightweight readiness check omitted (delegated to higher layer if needed)
    const client = this.getClientFn(sessionId);
    if (!client) throw new Error(`Client not found for session ${sessionId}`);

    const now = new Date();

    // Template resolution delegated
    const templateContent = await resolveTemplateContent(options.templateId, options.templateVariables);
    const finalText = templateContent || text;

    const sensitivity = detectAndRedactSensitive(finalText);
    const storedText = sensitivity.isSensitive ? sensitivity.redactedText : finalText;
    const maskedText = sensitivity.isSensitive ? sensitivity.maskedText : finalText;

    const pendingDoc = createMessage({
      messageId: `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      sessionId,
      to,
      text: storedText,
      status: MessageStatus.PENDING,
      ack: MessageAck.ACK_PENDING,
      sentAt: now,
      correlationId: options.correlationId,
      templateId: options.templateId,
      templateVariables: options.templateVariables,
      retryCount: 0,
      isSensitive: sensitivity.isSensitive,
      sensitiveCategory: sensitivity.category,
      maskedText: sensitivity.isSensitive ? maskedText : undefined,
      protectedFragments: sensitivity.isSensitive ? sensitivity.fragments : undefined,
      parentMessageId: options.parentMessageId
    });

    const savedPending = await saveMessage(pendingDoc);

    const pendingDbId = savedPending && ((savedPending as unknown) as { _id?: unknown })._id ? String(((savedPending as unknown) as { _id?: unknown })._id) : ((savedPending as unknown) as { messageId?: string }).messageId;

    try {
      const sent = await client.sendMessage(to, finalText);

      await updateMessageById(String(((savedPending as unknown) as { _id?: unknown })._id), {
        $set: { messageId: sent.id.id, status: MessageStatus.SENT, ack: MessageAck.ACK_SERVER, retryCount: 0 }
      }).exec();

      this.emit('message:sent', {
        type: WebhookEventType.MESSAGE_SENT,
        timestamp: now,
        sessionId,
        correlationId: options.correlationId,
        data: { messageId: sent.id.id, to, text: finalText, status: MessageStatus.SENT, ack: MessageAck.ACK_SERVER }
      });

      this.logger.info(`Message sent (dbId=${pendingDbId} waId=${sent.id.id}) to ${to} via session ${sessionId}`);

      return {
        messageId: pendingDbId as string,
        sessionId,
        to,
        text: sensitivity.isSensitive ? maskedText : finalText,
        status: MessageStatus.SENT,
        ack: MessageAck.ACK_SERVER,
        sentAt: (((savedPending as unknown) as { sentAt?: Date }).sentAt) || now,
        ...(options.correlationId && { correlationId: options.correlationId }),
        ...(options.templateId && { templateId: options.templateId }),
        ...(options.templateVariables && { templateVariables: options.templateVariables }),
        ...(options.parentMessageId && { parentMessageId: options.parentMessageId }),
        ...(sensitivity.isSensitive && { isSensitive: true, sensitiveCategory: sensitivity.category, maskedText })
      } as PrivateMessage;
    } catch (error) {
      const errorInfo: MessageError = { code: 'SEND_FAILED', message: error instanceof Error ? error.message : 'Unknown error', timestamp: new Date(), retryable: true };
      await updateMessageById(String(((savedPending as unknown) as { _id?: unknown })._id), { $set: { status: MessageStatus.FAILED, error: errorInfo } }).exec();

      this.emit('message:failed', { type: WebhookEventType.MESSAGE_FAILED, timestamp: new Date(), sessionId, correlationId: options.correlationId, data: { messageId: pendingDbId, to, text: finalText, status: MessageStatus.FAILED, error: errorInfo } });
      throw error;
    }
  }

  async getMessageById(messageId: string): Promise<PrivateMessage | null> {
    // Delegate to repository-level finder
    const msg = await (await import('../../repositories/message.repository')).findMessageByMessageId(messageId);
    if (!msg) return null;

    return {
      messageId: msg.messageId || (typeof msg._id === 'string' ? msg._id : (msg._id as { toString(): string }).toString()),
      to: msg.to,
      text: msg.isSensitive && msg.maskedText ? msg.maskedText : msg.text,
      isSensitive: !!msg.isSensitive,
      maskedText: msg.maskedText,
      status: msg.status as MessageStatus,
      ack: convertAckToNumber(msg.ack),
      sessionId: msg.sessionId,
      sentAt: msg.sentAt,
      deliveredAt: msg.deliveredAt,
      readAt: msg.readAt,
      correlationId: msg.correlationId,
      templateId: msg.templateId,
      templateVariables: msg.templateVariables
    } as PrivateMessage;
  }
}
