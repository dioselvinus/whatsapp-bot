import { aggregateMessageStatusCounts, MessageStatsFilters } from '../../repositories/message.repository';
import { MessageStatus } from '../../types';

export interface MessageStatsResult {
  total: number;
  byStatus: Record<string, number>;
  deliveredRate: number;
  readRate: number;
  failureRate: number;
}

export class MessageStatsService {
  async getStats(filters: MessageStatsFilters): Promise<MessageStatsResult> {
    const { counts, total } = await aggregateMessageStatusCounts(filters);
    const delivered = counts[MessageStatus.DELIVERED] || 0;
    const read = counts[MessageStatus.READ] || 0;
    const failed = counts[MessageStatus.FAILED] || 0;
    return {
      total,
      byStatus: counts,
      deliveredRate: total ? delivered / total : 0,
      readRate: total ? read / total : 0,
      failureRate: total ? failed / total : 0
    };
  }
}
