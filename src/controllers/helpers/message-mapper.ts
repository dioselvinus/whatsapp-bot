import { PrivateMessage } from '../../types';
import { MessageAck, MessageStatus } from '../../types';

export const mapHistoryItemToDto = (m: PrivateMessage) => ({
  messageId: m.messageId,
  to: m.to,
  text: m.text,
  status: m.status as unknown as MessageStatus,
  ack: (m.ack as MessageAck) || MessageAck.ACK_PENDING,
  sessionId: m.sessionId,
  sentAt: (m.sentAt as Date).toISOString(),
  ...(m.deliveredAt && { deliveredAt: (m.deliveredAt as Date).toISOString() }),
  ...(m.readAt && { readAt: (m.readAt as Date).toISOString() }),
  ...(m.correlationId && { correlationId: m.correlationId }),
  ...(m.isSensitive ? { isSensitive: true, sensitiveCategory: m.sensitiveCategory, maskedText: m.maskedText } : {})
});

export const mapMessageToStatusDto = (message: { _id: { toString(): string } | string; status: string; ack?: number; sentAt: Date; deliveredAt?: Date; readAt?: Date; error?: { message?: string }; retryCount?: number; isSensitive?: boolean; maskedText?: string; text?: string; sensitiveCategory?: string }) => ({
  id: typeof message._id === 'string' ? message._id : message._id.toString(),
  status: message.status as MessageStatus,
  ack: message.ack as MessageAck,
  sentAt: message.sentAt.toISOString(),
  ...(message.deliveredAt && { deliveredAt: message.deliveredAt.toISOString() }),
  ...(message.readAt && { readAt: message.readAt.toISOString() }),
  ...(message.error?.message && { errorMessage: message.error.message }),
  retryCount: message.retryCount || 0,
  text: message.isSensitive && message.maskedText ? message.maskedText : (message.text || ''),
  ...(message.isSensitive ? { isSensitive: true, sensitiveCategory: message.sensitiveCategory, maskedText: message.maskedText } : {})
});
