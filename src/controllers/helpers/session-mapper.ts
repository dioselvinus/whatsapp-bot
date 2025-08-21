import {
  SessionsQuery,
  SessionFilters,
  SessionInfo
} from '../../types/index';
import { SessionInfoResponseDto } from '../../dto/index';

/**
 * Parse and validate session query parameters
 */
export function parseSessionsQuery(query: SessionsQuery): {
  filters: SessionFilters;
  page: number;
  limit: number;
  skip: number;
} {
  const page = Math.max(1, parseInt(String(query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(query.limit), 10) || 20));
  const skip = (page - 1) * limit;

  const filters: SessionFilters = {};
  if (query.status) filters.status = query.status;
  if (query.isActive !== undefined) filters.isActive = query.isActive === 'true';

  return { filters, page, limit, skip };
}

/**
 * Calculate pagination information
 */
export function calculatePagination(page: number, limit: number, totalCount: number): {
  page: number;
  limit: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
} {
  const totalPages = Math.ceil(totalCount / limit);
  return {
    page,
    limit,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1
  };
}

/**
 * Map SessionInfo to DTO
 */
export function mapSessionInfoToDto(session: SessionInfo): SessionInfoResponseDto {
  return {
    sessionId: session.sessionId,
    status: session.status,
    createdAt: session.createdAt.toISOString(),
    lastActivity: session.lastActivity.toISOString(),
    isActive: session.isActive,
    ...(session.phoneNumber && { phoneNumber: session.phoneNumber }),
    ...(session.qrCode && { qrCode: session.qrCode }),
    ...(session.metadata && { metadata: session.metadata })
  };
}

/**
 * Centralized error handler for controller methods that requires logger
 */
export function handleControllerError(
  logger: { error: (msg: string, err?: unknown, meta?: Record<string, unknown>) => void },
  error: unknown,
  correlationId?: string,
  startTime?: number,
  res?: { status: (code: number) => { json: (body: unknown) => void } },
  defaultMessage = 'An error occurred',
  statusCode = 500
): void {
  logger.error(`${defaultMessage}:`, error, {
    correlationId,
    duration: typeof startTime === 'number' ? Date.now() - startTime : undefined
  });

  const response = {
    success: false,
    error: error instanceof Error ? error.message : defaultMessage,
    correlationId,
    timestamp: new Date()
  } as any;

  if (res) {
    res.status(statusCode).json(response);
  }
}
