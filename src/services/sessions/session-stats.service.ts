import { aggregateSessionStatusCounts } from '../../repositories/session.repository';
import { SessionStatus } from '../../types';

export interface SessionStatsResult {
  total: number;
  byStatus: Record<string, number>;
  activeCount: number;
}

export class SessionStatsService {
  async getStats(): Promise<SessionStatsResult> {
    const { counts, total } = await aggregateSessionStatusCounts();
    return {
      total,
      byStatus: counts,
      activeCount: counts[SessionStatus.READY] || 0
    };
  }
}
