import { Logger } from '../../utils/logger';
import { ClientManager } from './client-manager';
import { MessageSender } from './message-sender';
import { RetryWorker } from './retry-worker';
import { SessionManager } from './session-manager';
import { MessageManager } from './message-manager';
import { EventEmitter } from 'events';
import { AppConfig } from '../../types';
import { WebhookDispatcher } from '../webhooks/dispatcher';

export const createWhatsAppStack = async (config: AppConfig) => {
  const logger = Logger.getInstance();
  const emitter = new EventEmitter();
  const clientManager = new ClientManager({ logger, mongoStore: null, emitter });
  const sender = new MessageSender({ logger, emit: emitter.emit.bind(emitter), getClient: (id: string) => clientManager.getClient(id), getAvailableSessionId: async () => null, config });
  const retry = new RetryWorker({ logger, sender, config: { retryWorker: config.retryWorker, sensitivity: { blockRetryCategories: config.sensitivity.blockRetryCategories } } });
  const sessionManager = new SessionManager(clientManager, logger);
  const messageManager = new MessageManager(sender, logger);

  // start webhook dispatcher (if configured) so internal events are posted to external webhook endpoints
  try {
    const dispatcher = new WebhookDispatcher({ webhooks: config.webhooks || [], emitter, logger });
    dispatcher.start();
  } catch (err) {
    logger.error('Failed to start WebhookDispatcher', err);
  }

  return { clientManager, sender, retry, sessionManager, messageManager };
};
