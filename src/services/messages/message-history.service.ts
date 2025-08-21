import { MessageFilters, MessageStatus, PrivateMessage } from '../../types';
import { findMessages, countMessages, findMessageByMessageId } from '../../repositories/message.repository';
import { mapDocsToPrivateMessages, mapDocToPrivateMessage } from './helpers/history-mapper';
import { LeanMessage } from '../../types/messages';

export interface MessageHistoryQueryOptions {
  sessionId?: string;
  to?: string;
  status?: MessageStatus;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export class MessageHistoryService {
  async getHistory(options: MessageHistoryQueryOptions): Promise<{
    messages: PrivateMessage[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  }> {
    const {
      sessionId,
      to,
      status,
      startDate,
      endDate,
      page = 1,
      limit = 20,
      sortBy = 'sentAt',
      sortOrder = 'desc'
    } = options;

    const filters: MessageFilters = {};
    if (sessionId) filters.sessionId = sessionId;
    if (to) filters.to = to;
    if (status) filters.status = status;
    if (startDate || endDate) {
      const range: Record<string, Date> = {};
      if (startDate) range.$gte = startDate;
      if (endDate) range.$lte = endDate;
      // assign as unknown to match MessageFilters shape which allows mixed shapes for sentAt
      (filters as Record<string, unknown>).sentAt = range as unknown as Record<string, unknown>;
    }

    const skip = (page - 1) * limit;
    const sortObj: Record<string, 1 | -1> = {};
    sortObj[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const [docs, total] = await Promise.all([
      findMessages(filters, sortObj, skip, limit),
      countMessages(filters)
    ]);

    const totalPages = Math.ceil(total / limit);

    const messages = mapDocsToPrivateMessages(docs);

    return {
      messages,
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1
    };
  }

  async getMessageById(messageId: string): Promise<PrivateMessage | null> {
    const msg = await findMessageByMessageId(messageId);
    if (!msg) return null;
    // reuse mapper for a single document
    return mapDocToPrivateMessage(msg as LeanMessage);
  }
}
