import { MessageHistoryService } from '../messages/message-history.service';
import { MessageSender } from './message-sender';
import { Message } from '../../models';
import { MessageStatus, PrivateMessage } from '../../types';
import { Logger } from '../../utils/logger';
import { SendMessageOptions } from '../../types/service';
import { LeanMessage } from '../../types/messages';

export class MessageManager {
  private sender: MessageSender;
  private logger: Logger;

  constructor(sender: MessageSender, logger: Logger) {
    this.sender = sender;
    this.logger = logger;
    this.logger.debug('MessageManager initialized');
  }

  async send(to: string, text: string, options: SendMessageOptions) {
    return this.sender.send(to, text, options);
  }

  async getMessageById(messageId: string): Promise<PrivateMessage | null> {
    // Prefer repository lookup to avoid pulling sender internals
    const repo = await import('../../repositories/message.repository');
    const found = await repo.findMessageByMessageId(messageId);
    if (!found) return null;

    const lm = found as LeanMessage;

    return {
      messageId: lm.messageId || (typeof lm._id === 'string' ? lm._id : (lm._id as { toString(): string }).toString()),
      to: lm.to,
      text: lm.isSensitive && lm.maskedText ? lm.maskedText : lm.text,
      isSensitive: !!lm.isSensitive,
      maskedText: lm.maskedText,
      status: lm.status as unknown as MessageStatus,
      ack: lm.ack as unknown as number,
      sessionId: lm.sessionId,
      sentAt: lm.sentAt,
      deliveredAt: lm.deliveredAt,
      readAt: lm.readAt,
      correlationId: lm.correlationId,
      templateId: lm.templateId,
      templateVariables: lm.templateVariables
    } as PrivateMessage;
  }

  async getHistory(opts: Parameters<MessageHistoryService['getHistory']>[0]) {
    const svc = new MessageHistoryService();
    return svc.getHistory(opts);
  }

  async retryMessage(originalId: string) {
    const original = await Message.findById(originalId);
    if (!original) throw new Error('Message not found');
    if (original.status !== MessageStatus.FAILED) throw new Error('Only failed messages can be retried');

    // incremental retry tracking
    original.retryCount = (original.retryCount || 0) + 1;
    original.lastRetryAt = new Date();
    await original.save();

    const resendText = original.isSensitive && original.maskedText ? original.maskedText : original.text;

    const newMsg = await this.send(resendText ? original.to : original.to, resendText || original.text, {
      sessionId: original.sessionId
    } as SendMessageOptions);

    await Message.findByIdAndUpdate(newMsg.messageId, { parentMessageId: String(original._id) });

    return { ...newMsg, parentMessageId: String(original._id), retryCount: 0 };
  }
}
