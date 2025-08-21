import { findRetryCandidates } from '../../repositories/message.repository';
import { MessageRetryService } from '../../services/messages/message-retry.service';
import { Logger } from '../../utils/logger';
import { MessageSender } from './message-sender';
import mongoose from 'mongoose';

export interface RetryWorkerConfig {
  enabled: boolean;
  intervalMs: number;
  jitterMs?: number;
  batchSize: number;
  maxRetries: number;
}

export interface RetryWorkerDeps {
  logger: Logger;
  sender: MessageSender;
  config: { retryWorker: RetryWorkerConfig; sensitivity: { blockRetryCategories: string[] } };
}

export class RetryWorker {
  private logger: Logger;
  private sender: MessageSender;
  private cfg: RetryWorkerConfig;
  private sensitivityCfg: { blockRetryCategories: string[] };
  private retryService: MessageRetryService;
  // timer handle
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: RetryWorkerDeps) {
    this.logger = deps.logger;
    this.sender = deps.sender;
    this.cfg = deps.config.retryWorker;
    this.sensitivityCfg = deps.config.sensitivity;
    this.retryService = new MessageRetryService({ logger: this.logger, sender: this.sender, blockRetryCategories: this.sensitivityCfg.blockRetryCategories, maxRetries: this.cfg.maxRetries });
  }

  start(): void {
    if (!this.cfg.enabled) { this.logger.info('Retry worker disabled'); return; }
    const schedule = () => {
      const jitter = Math.floor(Math.random() * (this.cfg.jitterMs || 0));
      this.timer = setTimeout(async () => {
        try {
          await this.runCycle();
        } catch (err) {
          this.logger.error('Retry worker cycle failed', err);
        } finally {
          schedule();
        }
      }, this.cfg.intervalMs + jitter);
    };
    this.logger.info('Retry worker started', { intervalMs: this.cfg.intervalMs });
    schedule();
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer as ReturnType<typeof setTimeout>);
      this.timer = null;
      this.logger.info('Retry worker stopped');
    }
  }

  private async runCycle(): Promise<void> {
    const start = Date.now();

    if (mongoose.connection.readyState !== 1) {
      this.logger.warn('RetryWorker: mongoose not connected, skipping runCycle', { readyState: mongoose.connection.readyState });
      return;
    }

    const candidates = await findRetryCandidates(this.cfg.maxRetries, this.cfg.batchSize);

    if (!candidates.length) { this.logger.debug('Retry worker: no candidates'); return; }

    for (const msg of candidates) {
      // msg is a LeanMessage (typed); stringify _id safely
      const idStr = typeof msg._id === 'string' ? msg._id : (msg._id && typeof (msg._id as { toString(): string }).toString === 'function' ? (msg._id as { toString(): string }).toString() : String(msg._id));
      try {
        await this.retryService.requeueOrSend(msg);
      } catch (e) {
        this.logger.warn('Retry attempt failed', { id: idStr, error: e instanceof Error ? e.message : String(e) });
      }
    }

    this.logger.info('Retry cycle complete', { durationMs: Date.now() - start, processed: candidates.length });
  }
}
