import mongoose from 'mongoose';
import { Logger } from '../utils/logger';

const logger = Logger.getInstance();

export class DatabaseManager {
  private static instance: DatabaseManager;
  private isConnected = false;

  private constructor() {}

  public static getInstance(): DatabaseManager {
    if (!DatabaseManager.instance) DatabaseManager.instance = new DatabaseManager();
    return DatabaseManager.instance;
  }

  public async connect(mongoUri: string): Promise<void> {
    logger.info('DatabaseManager.connect called', { mongoUri });

    if (this.isConnected && mongoose.connection.readyState === 1) {
      logger.info('Database already connected');
      return;
    }

    try {
      logger.debug('Attempting mongoose.connect', { readyStateBefore: mongoose.connection.readyState });
      await mongoose.connect(mongoUri, {
        maxPoolSize: 10,
        minPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        family: 4,
        maxIdleTimeMS: 30000,
        waitQueueTimeoutMS: 5000
      });

      this.isConnected = true;
      logger.info('Database connected successfully', {
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host,
        port: mongoose.connection.port,
        name: mongoose.connection.name
      });

      this.setupConnectionListeners();
    } catch (error) {
      this.isConnected = false;
      logger.error('Database connection error (connect)', error, { readyState: mongoose.connection.readyState });
      throw error;
    }
  }

  private setupConnectionListeners(): void {
    mongoose.connection.on('error', (error) => {
      logger.error('Database connection error:', error);
      this.isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('Database disconnected');
      this.isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('Database reconnected');
      this.isConnected = true;
    });
  }

  public async disconnect(): Promise<void> {
    if (!this.isConnected && mongoose.connection.readyState === 0) {
      logger.info('Database already disconnected');
      return;
    }

    try {
      await mongoose.disconnect();
      this.isConnected = false;
      logger.info('Database disconnected successfully');
    } catch (error) {
      logger.error('Database disconnection error:', error);
      throw error;
    }
  }

  public isDbConnected(): boolean {
    return this.isConnected && mongoose.connection.readyState === 1;
  }

  public getConnectionStatus(): string {
    const states: Record<number, string> = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
    return states[mongoose.connection.readyState] || 'unknown';
  }

  public async getHealthInfo(): Promise<any> {
    const connection = mongoose.connection;
    return {
      status: this.getConnectionStatus(),
      readyState: connection.readyState,
      host: connection.host,
      port: connection.port,
      name: connection.name,
      uptime: connection.readyState === 1 ? Date.now() - (connection as any)._startTime : undefined
    };
  }
}
