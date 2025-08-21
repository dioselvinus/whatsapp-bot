/**
 * Session Routes
 *
 * @fileoverview Express routes for session-related API endpoints.
 * Provides RESTful API for managing WhatsApp sessions.
 */

import { Router, Request, Response } from 'express';
import { SessionController } from '../controllers/session.controller';
import { RequestWithCorrelation } from '../types';
import {
  validateCreateSession,
  validatePagination
} from '../utils/validation';

const router = Router();
const sessionController = new SessionController();

// Type-safe wrapper function to bridge Express Request to RequestWithCorrelation
const wrapHandler = (handler: (req: RequestWithCorrelation, res: Response) => Promise<void>) => {
  return (req: Request, res: Response): Promise<void> => {
    // Cast the request to include correlationId (added by middleware)
    return handler(req as RequestWithCorrelation, res);
  };
};

/**
 * @route   POST /api/v1/sessions
 * @desc    Create a new WhatsApp session
 * @access  Private
 * @param   {CreateSessionRequestDto} body - Session creation data
 * @returns {CreateSessionResponseDto} Session creation response
 */
router.post('/', validateCreateSession, wrapHandler(sessionController.createSession));

/**
 * @route   GET /api/v1/sessions
 * @desc    Get all sessions with pagination and filtering
 * @access  Private
 * @query   {GetSessionsRequestDto} query - Filter and pagination parameters
 * @returns {GetSessionsResponseDto} Paginated session list
 */
router.get('/', validatePagination, wrapHandler(sessionController.getSessions));

/**
 * @route   GET /api/v1/sessions/stats
 * @desc    Get session statistics
 * @access  Private
 * @returns {SessionStatsResponseDto} Session statistics
 */
router.get('/stats', wrapHandler(sessionController.getSessionStats));

/**
 * @route   GET /api/v1/sessions/:id
 * @desc    Get session by ID
 * @access  Private
 * @param   {string} id - Session ID
 * @returns {SessionInfoResponseDto} Session information
 */
router.get('/:id', wrapHandler(sessionController.getSession));

/**
 * @route   DELETE /api/v1/sessions/:id
 * @desc    Delete session by ID
 * @access  Private
 * @param   {string} id - Session ID
 * @returns {DeleteSessionResponseDto} Deletion confirmation
 */
router.delete('/:id', wrapHandler(sessionController.deleteSession));

/**
 * @route   GET /api/v1/sessions/:id/qr
 * @desc    Get session QR code
 * @access  Private
 * @param   {string} id - Session ID
 * @returns {SessionQRResponseDto} QR code data
 */
router.get('/:id/qr', wrapHandler(sessionController.getSessionQR));

/**
 * @route   POST /api/v1/sessions/:id/restart
 * @desc    Restart a session
 * @access  Private
 * @param   {string} id - Session ID
 * @returns {CreateSessionResponseDto} Restart result
 */
router.post('/:id/restart', wrapHandler(sessionController.restartSession));

/**
 * @route   PUT /api/v1/sessions/:id/webhook
 * @desc    Set or update webhook for a session
 * @access  Private
 * @param   {string} id - Session ID
 * @param   {WebhookConfig} body - Webhook configuration
 * @returns {WebhookConfig} Updated webhook configuration
 */
router.put('/:id/webhook', wrapHandler(sessionController.setSessionWebhook));

/**
 * @route   PATCH /api/v1/sessions/:id/webhook
 * @desc    Patch specific webhook fields for a session
 * @access  Private
 * @param   {string} id - Session ID
 * @param   {Partial<WebhookConfig>} body - Partial webhook configuration
 * @returns {WebhookConfig} Updated webhook configuration
 */
router.patch('/:id/webhook', wrapHandler(sessionController.updateSessionWebhook));

/**
 * @route   DELETE /api/v1/sessions/:id/webhook
 * @desc    Remove session webhook configuration
 * @access  Private
 * @param   {string} id - Session ID
 * @returns {void}
 */
router.delete('/:id/webhook', wrapHandler(sessionController.clearSessionWebhook));

export { router as sessionRoutes };
