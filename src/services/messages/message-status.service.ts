import { findMessageById, findMessageByMessageId } from '../../repositories/message.repository';
import { MessageStatus, MessageAck } from '../../types';

export class MessageStatusService {
  async getStatusByMessageId(messageId: string): Promise<{ messageId: string; status: MessageStatus; ack: MessageAck; updatedAt?: Date } | null> {
    const doc = await findMessageByMessageId(messageId);
    if (!doc) return null;
    const idStr = typeof doc._id === 'string' ? doc._id : (doc._id as { toString(): string }).toString();
    return {
      messageId: doc.messageId || idStr,
      status: (doc.status as unknown as MessageStatus) || MessageStatus.FAILED,
      ack: (doc.ack as unknown as MessageAck) || (MessageAck.ACK_PENDING as unknown as MessageAck),
      updatedAt: (doc.sentAt as Date) || undefined
    };
  }

  async getStatusById(id: string): Promise<{ messageId: string; status: MessageStatus; ack: MessageAck; updatedAt?: Date } | null> {
    const doc = await findMessageById(id);
    if (!doc) return null;
    const idStr = typeof doc._id === 'string' ? doc._id : (doc._id as { toString(): string }).toString();
    return {
      messageId: doc.messageId || idStr,
      status: (doc.status as unknown as MessageStatus) || MessageStatus.FAILED,
      ack: (doc.ack as unknown as MessageAck) || (MessageAck.ACK_PENDING as unknown as MessageAck),
      updatedAt: doc.sentAt || undefined
    };
  }
}
