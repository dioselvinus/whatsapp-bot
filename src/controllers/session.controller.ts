/**
 * Session Controller
 *
 * @fileoverview Express controllers for session-related API endpoints.
 * Handles session creation, management, and status monitoring.
 */

import { Response } from 'express';
import { WhatsAppService } from '../services/whatsapp.service';
import { RequestWithCorrelation } from '../types/index';
import { Logger } from '../utils/logger';
import * as handlers from './handlers/session-handlers';

export class SessionController {
  private whatsappService?: WhatsAppService;
  private logger: Logger;

  constructor() {
    // Do not eagerly initialize WhatsAppService here; it may run DB queries
    // before mongoose is connected. Initialize lazily inside handlers.
    this.logger = Logger.getInstance();
  }

  /**
   * Create a new WhatsApp session
   * POST /api/v1/sessions
   */
  public createSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const whatsappService = this.whatsappService ??= WhatsAppService.getInstance();
    return handlers.createSessionHandler(req, res, whatsappService, this.logger);
  };

  /**
   * Get all sessions - Optimized with Promise.all for better performance
   * GET /api/v1/sessions
   */
  public getSessions = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.getSessionsHandler(req, res, this.logger);
  };

  /**
   * Get session by ID
   * GET /api/v1/sessions/:id
   */
  public getSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.getSessionHandler(req, res, this.logger);
  };

  /**
   * Delete session by ID
   * DELETE /api/v1/sessions/:id
   */
  public deleteSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const whatsappService = this.whatsappService ??= WhatsAppService.getInstance();
    return handlers.deleteSessionHandler(req, res, whatsappService, this.logger);
  };

  /**
   * Get session QR code
   * GET /api/v1/sessions/:id/qr
   */
  public getSessionQR = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const whatsappService = this.whatsappService ??= WhatsAppService.getInstance();
    return handlers.getSessionQRHandler(req, res, whatsappService, this.logger);
  };

  /**
   * Restart session
   * POST /api/v1/sessions/:id/restart
   */
  public restartSession = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    const whatsappService = this.whatsappService ??= WhatsAppService.getInstance();
    return handlers.restartSessionHandler(req, res, whatsappService, this.logger);
  };

  /**
   * Get session statistics
   * GET /api/v1/sessions/stats
   */
  public getSessionStats = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.getSessionStatsHandler(req, res, this.logger);
  };

  /**
   * Set session webhook configuration
   * POST /api/v1/sessions/:id/webhook
   */
  public setSessionWebhook = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.setSessionWebhookHandler(req, res, this.logger);
  };

  /**
   * Update session webhook configuration
   * PUT /api/v1/sessions/:id/webhook
   */
  public updateSessionWebhook = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.updateSessionWebhookHandler(req, res, this.logger);
  };

  /**
   * Clear session webhook configuration
   * DELETE /api/v1/sessions/:id/webhook
   */
  public clearSessionWebhook = async (req: RequestWithCorrelation, res: Response): Promise<void> => {
    return handlers.clearSessionWebhookHandler(req, res, this.logger);
  };
}
