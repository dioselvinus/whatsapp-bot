import { LeanMessage } from '../../../types/messages';
import { PrivateMessage } from '../../../types';
import { MessageStatus, MessageAck } from '../../../types';

export function mapDocToPrivateMessage(lm: LeanMessage): PrivateMessage {
  const displayText = lm.isSensitive && lm.maskedText ? lm.maskedText : lm.text;
  return {
    messageId: typeof lm._id === 'string' ? lm._id : (lm._id as { toString(): string }).toString(),
    sessionId: lm.sessionId,
    to: lm.to,
    text: displayText,
    status: lm.status as MessageStatus,
    ack: (lm.ack as MessageAck) || (MessageAck.ACK_PENDING as unknown as number),
    sentAt: lm.sentAt,
    ...(lm.deliveredAt && { deliveredAt: lm.deliveredAt }),
    ...(lm.readAt && { readAt: lm.readAt }),
    ...(lm.correlationId && { correlationId: lm.correlationId }),
    ...(lm.templateId && { templateId: lm.templateId }),
    ...(lm.templateVariables && { templateVariables: lm.templateVariables }),
    ...(lm.error && { error: lm.error }),
    ...(lm.isSensitive ? { isSensitive: true, sensitiveCategory: lm.sensitiveCategory, maskedText: lm.maskedText } : {})
  } as PrivateMessage;
}

export function mapDocsToPrivateMessages(docs: LeanMessage[]): PrivateMessage[] {
  return docs.map(d => mapDocToPrivateMessage(d));
}
