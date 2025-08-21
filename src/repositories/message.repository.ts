import { Message } from '../models';
import { MessageFilters, MessageStatus } from '../types';
import { LeanMessage } from '../types/messages';
import type { PipelineStage } from 'mongoose';

// Data access layer for Message collection (no logging, pure DB ops)

export const createMessage = (data: Record<string, unknown>) => new Message(data);

export const saveMessage = async (doc: InstanceType<typeof Message>): Promise<InstanceType<typeof Message>> => doc.save();

export const findMessageByMessageId = async (messageId: string): Promise<LeanMessage | null> =>
  Message.findOne({ messageId }).lean().exec() as Promise<LeanMessage | null>;

export const findMessageById = async (id: string): Promise<LeanMessage | null> =>
  Message.findById(id).lean().exec() as Promise<LeanMessage | null>;

export const updateMessageById = (id: string, update: Record<string, unknown>) => Message.findByIdAndUpdate(id, update);

export const updateMessage = (filter: Record<string, unknown>, update: Record<string, unknown>) => Message.findOneAndUpdate(filter, update);

export const findMessages = (filters: MessageFilters, sort: Record<string, 1 | -1>, skip: number, limit: number): Promise<LeanMessage[]> =>
  Message.find(filters).sort(sort).skip(skip).limit(limit).lean().exec() as Promise<LeanMessage[]>;

export const countMessages = (filters: MessageFilters) => Message.countDocuments(filters);

export const findRetryCandidates = (maxRetries: number, batchSize: number): Promise<LeanMessage[]> =>
  Message.find({
    status: MessageStatus.FAILED,
    'error.retryable': true,
    $or: [ { retryCount: { $lt: maxRetries } }, { retryCount: { $exists: false } } ]
  }).sort({ lastRetryAt: 1, sentAt: 1 }).limit(batchSize).lean().exec() as Promise<LeanMessage[]>;

export interface MessageStatsFilters {
  sessionId?: string;
  to?: string;
  startDate?: Date;
  endDate?: Date;
}

export const aggregateMessageStatusCounts = async (filters: MessageStatsFilters): Promise<{ counts: Record<string, number>; total: number }> => {
  const match: Record<string, unknown> = {};
  if (filters.sessionId) match.sessionId = filters.sessionId;
  if (filters.to) match.to = filters.to;
  if (filters.startDate || filters.endDate) {
    match.sentAt = {} as Record<string, unknown>;
    if (filters.startDate) (match.sentAt as Record<string, unknown>).$gte = filters.startDate;
    if (filters.endDate) (match.sentAt as Record<string, unknown>).$lte = filters.endDate;
  }

  const pipeline: unknown[] = [ { $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } } ];
  const rows = await Message.aggregate(pipeline as PipelineStage[]) as unknown as Array<{ _id: string; count: number }>;
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r._id as string] = r.count as number;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total };
};
