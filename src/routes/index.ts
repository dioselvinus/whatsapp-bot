/**
 * Routes Index
 * 
 * @fileoverview Main router configuration that combines all API routes.
 * Provides a centralized entry point for all API endpoints.
 */

import { Router } from 'express';
import { messageRoutes } from './messages';
import { sessionRoutes } from './sessions';

const router = Router();

/**
 * API Routes Configuration
 * 
 * All routes are prefixed with /api/v1 in the main application
 */

// Message routes - /api/v1/messages
router.use('/messages', messageRoutes);

// Session routes - /api/v1/sessions  
router.use('/sessions', sessionRoutes);

// Health check endpoint
router.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: 'WhatsApp Private Messaging Service',
      version: '1.0.0',
      status: 'healthy',
      timestamp: new Date().toISOString()
    }
  });
});

// API information endpoint
router.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: 'WhatsApp Private Messaging Service',
      version: '1.0.0',
      description: 'A robust WhatsApp service designed exclusively for sending private 1:1 messages',
      endpoints: {
        messages: {
          'POST /messages/send': 'Send a private message',
          'GET /messages/history': 'Get message history',
          'GET /messages/:id/status': 'Get message status',
          'POST /messages/:id/retry': 'Retry failed message',
          'GET /messages/stats': 'Get message statistics'
        },
        sessions: {
          'POST /sessions': 'Create new session',
          'GET /sessions': 'Get all sessions',
          'GET /sessions/:id': 'Get session by ID',
          'DELETE /sessions/:id': 'Delete session',
          'GET /sessions/:id/qr': 'Get session QR code',
          'POST /sessions/:id/restart': 'Restart session',
          'GET /sessions/stats': 'Get session statistics'
        }
      },
      documentation: '/api/v1/docs',
      timestamp: new Date().toISOString()
    }
  });
});

export { router as apiRoutes };
