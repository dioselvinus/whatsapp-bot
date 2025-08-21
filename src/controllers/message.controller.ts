/**
 * Message Controller
 * 
 * @fileoverview Express controllers for message-related API endpoints.
 * Handles sending messages, retrieving message history, and message status updates.
 */

import { Response } from 'express';
import { WhatsAppService } from '../services/whatsapp.service';
import { RequestWithCorrelation } from '../types/index';
import { Logger } from '../utils/logger';
import * as handlers from './handlers/message-handlers';

export class MessageController {
  private whatsappService?: WhatsAppService;
  private logger: Logger;

  constructor() {
    this.logger = Logger.getInstance();
  }

  /**
   * Send a private message
   * POST /api/v1/messages/send
   */
  public sendMessage = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const whatsappService = this.whatsappService ??= WhatsAppService.getInstance();
    return handlers.sendMessageHandler(req, res, whatsappService, this.logger);
  };

  /**
   * Get message history
   * GET /api/v1/messages/history
   */
  public getMessageHistory = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.getMessageHistoryHandler(req, res, this.logger);
  };

  /**
   * Get message status by ID
   * GET /api/v1/messages/:id/status
   */
  public getMessageStatus = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.getMessageStatusHandler(req, res, this.logger);
  };

  /**
   * Retry failed message
   * POST /api/v1/messages/:id/retry
   */
  public retryMessage = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const whatsappService = this.whatsappService ??= WhatsAppService.getInstance();
    return handlers.retryMessageHandler(req, res, whatsappService, this.logger);
  };

  /**
   * Get message statistics
   * GET /api/v1/messages/stats
   */
  public getMessageStats = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.getMessageStatsHandler(req, res, this.logger);
  };
}
