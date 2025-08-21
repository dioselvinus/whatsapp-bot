import { Session } from '../models';
import { SessionFilters, SessionStatus } from '../types';
import { SessionDoc } from '../types/messages';

export const createSessionDoc = (data: Record<string, unknown>): InstanceType<typeof Session> => new Session(data);

export const saveSession = async (doc: InstanceType<typeof Session>): Promise<InstanceType<typeof Session>> => doc.save();

export const findSessionBySessionId = async (sessionId: string): Promise<SessionDoc | null> => Session.findOne({ sessionId }).lean().exec() as Promise<SessionDoc | null>;

export const findSessionById = async (id: string): Promise<SessionDoc | null> => Session.findById(id).lean().exec() as Promise<SessionDoc | null>;

export const findOneSession = async (filter: Record<string, unknown>): Promise<SessionDoc | null> => Session.findOne(filter).lean().exec() as Promise<SessionDoc | null>;

export const updateSession = (filter: Record<string, unknown>, update: Record<string, unknown>) => Session.findOneAndUpdate(filter, update, { new: true });

export const deleteSession = (filter: Record<string, unknown>) => Session.findOneAndDelete(filter);

export const countSessions = (filter: Record<string, unknown>) => Session.countDocuments(filter);

export const listSessions = (filters: SessionFilters, skip: number, limit: number): Promise<SessionDoc[]> => Session.find(filters).sort({ lastActivity: -1 }).skip(skip).limit(limit).lean().exec() as Promise<SessionDoc[]>;

export const findActiveSessions = async (): Promise<SessionDoc[]> => Session.findActiveSessions() as Promise<SessionDoc[]>;

export const countActiveSessions = () => Session.countActiveSessions();

export const findRestorableSessions = async (): Promise<SessionDoc[]> => Session.find({ isActive: true, status: { $in: [SessionStatus.READY, SessionStatus.AUTHENTICATED] } }).lean().exec() as Promise<SessionDoc[]>;

export const aggregateSessionStatusCounts = async (): Promise<{ counts: Record<string, number>; total: number }> => {
  const pipeline: unknown[] = [ { $group: { _id: '$status', count: { $sum: 1 } } } ];
  const rows = await Session.aggregate(pipeline as any) as unknown as Array<{ _id: string; count: number }>;
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r._id as string] = r.count as number;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total };
};
