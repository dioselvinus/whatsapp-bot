/**
 * Message Routes
 * 
 * @fileoverview Express routes for message-related API endpoints.
 * Provides RESTful API for sending messages and retrieving message history.
 */

import { Router, Request, Response } from 'express';
import { MessageController } from '../controllers/message.controller';
import { RequestWithCorrelation } from '../types';
import { 
  validateSendMessage,
  validateGetMessageHistory,
  validateUuidParam
} from '../utils/validation';

const router = Router();
const messageController = new MessageController();

// Type-safe wrapper function to bridge Express Request to RequestWithCorrelation
const wrapHandler = (handler: (req: RequestWithCorrelation, res: Response) => Promise<void>) => {
  return (req: Request, res: Response): Promise<void> => {
    // Cast the request to include correlationId (added by middleware)
    return handler(req as RequestWithCorrelation, res);
  };
};

/**
 * @route   POST /api/v1/messages/send
 * @desc    Send a private message
 * @access  Private
 * @param   {SendMessageRequestDto} body - Message data
 * @returns {SendMessageResponseDto} Message sent response
 */
router.post('/send', validateSendMessage, wrapHandler(messageController.sendMessage));

/**
 * @route   GET /api/v1/messages/history
 * @desc    Get message history with pagination and filtering
 * @access  Private
 * @query   {GetMessageHistoryRequestDto} query - Filter and pagination parameters
 * @returns {GetMessageHistoryResponseDto} Paginated message history
 */
router.get('/history', validateGetMessageHistory, wrapHandler(messageController.getMessageHistory));

/**
 * @route   GET /api/v1/messages/:id/status
 * @desc    Get message status by ID
 * @access  Private
 * @param   {string} id - Message ID
 * @returns {MessageStatusResponseDto} Message status information
 */
router.get('/:id/status', validateUuidParam, wrapHandler(messageController.getMessageStatus));

/**
 * @route   POST /api/v1/messages/:id/retry
 * @desc    Retry a failed message
 * @access  Private
 * @param   {string} id - Message ID
 * @returns {SendMessageResponseDto} Retry result
 */
router.post('/:id/retry', validateUuidParam, wrapHandler(messageController.retryMessage));

/**
 * @route   GET /api/v1/messages/stats
 * @desc    Get message statistics
 * @access  Private
 * @query   {MessageStatsRequestDto} query - Optional filters
 * @returns {MessageStatsResponseDto} Message statistics
 */
router.get('/stats', wrapHandler(messageController.getMessageStats));

export { router as messageRoutes };
