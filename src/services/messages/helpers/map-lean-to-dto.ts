import type { LeanMessage } from '../../../types/messages';
import type { PrivateMessage } from '../../../types';
import type { MessageInfoResponseDto } from '../../../dto/messages';
import { MessageStatus } from '../../../types';
import { MessageAck } from '../../../types';

/**
 * Map a DB-lean message or internal PrivateMessage to the public DTO used by
 * HTTP responses. This is intentionally small and defensive — it accepts both
 * LeanMessage and PrivateMessage so it can be used across services/handlers.
 */
export function mapMessageToDto(msg: LeanMessage | PrivateMessage): MessageInfoResponseDto {
  // _id exists on LeanMessage but not on PrivateMessage — guard with a type check
  const possibleId = (msg as LeanMessage)._id as unknown as ObjectIdLike | undefined;
  const idStr = possibleId
    ? (typeof possibleId === 'string' ? possibleId : (possibleId && typeof (possibleId as any).toString === 'function' ? (possibleId as any).toString() : ''))
    : (msg as PrivateMessage).messageId || '';

  const sentAtIso = msg.sentAt ? (msg.sentAt as Date).toISOString() : new Date().toISOString();

  const base: MessageInfoResponseDto = {
    messageId: msg.messageId || idStr,
    sessionId: (msg as any).sessionId,
    to: (msg as any).to,
    text: (msg as any).isSensitive && (msg as any).maskedText ? (msg as any).maskedText : (msg as any).text || '',
    status: (msg as any).status as unknown as MessageStatus,
    ack: ((msg as any).ack as unknown as MessageAck) || (MessageAck.ACK_PENDING as unknown as MessageAck),
    sentAt: sentAtIso
  };

  if ((msg as any).deliveredAt) (base as any).deliveredAt = ((msg as any).deliveredAt as Date).toISOString();
  if ((msg as any).readAt) (base as any).readAt = ((msg as any).readAt as Date).toISOString();
  if ((msg as any).correlationId) (base as any).correlationId = (msg as any).correlationId;
  if ((msg as any).templateId) (base as any).templateId = (msg as any).templateId;
  if ((msg as any).templateVariables) (base as any).templateVariables = (msg as any).templateVariables;

  if ((msg as any).error) {
    (base as any).error = {
      code: (msg as any).error.code,
      message: (msg as any).error.message,
      timestamp: ((msg as any).error.timestamp as Date).toISOString(),
      retryable: !!(msg as any).error.retryable
    };
  }

  if ((msg as any).isSensitive) {
    (base as any).isSensitive = true;
    (base as any).sensitiveCategory = (msg as any).sensitiveCategory;
    if ((msg as any).maskedText) (base as any).maskedText = (msg as any).maskedText;
  }

  return base;
}

// ObjectId-like helper type
type ObjectIdLike = { toString(): string } | string;
