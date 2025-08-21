import { findMessageById, updateMessage } from '../../repositories/message.repository';
import { MessageStatus } from '../../types';
import { MessageSender } from '../whatsapp/message-sender';
import { Logger } from '../../utils/logger';
import { LeanMessage } from '../../types/messages';

export interface MessageRetryDeps {
  logger: Logger;
  sender: MessageSender;
  blockRetryCategories: string[];
  maxRetries: number;
}

export class MessageRetryService {
  private logger: Logger;
  private sender: MessageSender;
  private blockRetryCategories: string[];
  private maxRetries: number;

  constructor(deps: MessageRetryDeps) {
    this.logger = deps.logger;
    this.sender = deps.sender;
    this.blockRetryCategories = deps.blockRetryCategories || [];
    this.maxRetries = deps.maxRetries || 5;
  }

  private shouldBlockRetry(msg: Partial<LeanMessage>): boolean {
    if (!msg.isSensitive) return false;
    if (!msg.sensitiveCategory) return false;
    return this.blockRetryCategories.includes(msg.sensitiveCategory as string);
  }

  public async requeueOrSend(candidate: LeanMessage): Promise<void> {
    // check block
    if (this.shouldBlockRetry(candidate)) {
      this.logger.info('Blocking retry for sensitive message', { id: candidate._id, sensitiveCategory: candidate.sensitiveCategory });
      await updateMessage({ _id: candidate._id }, { $set: { status: MessageStatus.FAILED, 'error.retryable': false } }).exec();
      return;
    }

    // increment retryCount and set lastRetryAt
    const updates: Record<string, unknown> = {
      $inc: { retryCount: 1 as number },
      $set: { lastRetryAt: new Date(), status: MessageStatus.PENDING }
    };

    await updateMessage({ _id: candidate._id }, updates).exec();

    // If retries exhausted after increment, mark failed
    const refreshed = await findMessageById(String(candidate._id));
    const retryCount = (refreshed && (refreshed.retryCount ?? 0)) as number;
    if (retryCount > this.maxRetries) {
      await updateMessage({ _id: candidate._id }, { $set: { status: MessageStatus.FAILED, 'error.retryable': false } }).exec();
      this.logger.info('Retry limit exceeded, marking failed', { id: String(candidate._id), retryCount });
      return;
    }

    // delegate to sender
    const sendText = candidate.isSensitive && candidate.maskedText ? candidate.maskedText : candidate.text;
    try {
      await this.sender.send(candidate.to, sendText, { sessionId: candidate.sessionId, correlationId: candidate.correlationId, parentMessageId: String(candidate._id) });
      await updateMessage({ _id: candidate._id }, { $set: { status: MessageStatus.SENT } }).exec();
    } catch (e) {
      this.logger.warn('Retry send failed', { id: String(candidate._id), error: e instanceof Error ? e.message : String(e) });
      // will be retried in next run
    }
  }
}
