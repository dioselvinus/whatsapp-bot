/**
 * Jest Test Setup
 * 
 * @fileoverview Global test setup for Jest test suite.
 * Configures test environment, database connections, and common test utilities.
 */

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { Request, Response, NextFunction } from 'express';
import { RequestWithCorrelation } from '../types/index';

// Global test variables
let mongoServer: MongoMemoryServer;

// Mock Logger class before importing any modules that use it
jest.mock('../utils/logger', () => {
  const mockLoggerInstance = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
    log: jest.fn(),
    child: jest.fn(),
    startTimer: jest.fn()
  };

  return {
    Logger: {
      getInstance: jest.fn().mockReturnValue(mockLoggerInstance),
      createCorrelationId: jest.fn().mockReturnValue('test-correlation-id')
    },
    LogLevel: {
      ERROR: 'error',
      WARN: 'warn',
      INFO: 'info',
      HTTP: 'http',
      VERBOSE: 'verbose',
      DEBUG: 'debug',
      SILLY: 'silly'
    },
    requestLogger: jest.fn((req: Request, res: Response, next: NextFunction) => {
      (req as RequestWithCorrelation).correlationId = 'test-correlation-id';
      res.setHeader = jest.fn();
      res.on = jest.fn();
      next();
    })
  };
});

// Mock all models with comprehensive static methods
jest.mock('../models', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createMockModel = (name: string): any => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const MockModel: any = jest.fn().mockImplementation((data: Record<string, unknown>) => ({
      ...data,
      _id: `mock-${name.toLowerCase()}-id`,
      save: jest.fn().mockResolvedValue(true),
      toObject: jest.fn().mockReturnValue(data),
      toJSON: jest.fn().mockReturnValue(data)
    }));

    // Add static methods
    MockModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
      lean: jest.fn().mockReturnThis()
    });
    MockModel.findOne = jest.fn().mockResolvedValue(null);
    MockModel.findById = jest.fn().mockResolvedValue(null);
    MockModel.findOneAndUpdate = jest.fn().mockResolvedValue(null);
    MockModel.findByIdAndUpdate = jest.fn().mockResolvedValue(null);
    MockModel.deleteOne = jest.fn().mockResolvedValue({ deletedCount: 0 });
    MockModel.deleteMany = jest.fn().mockResolvedValue({ deletedCount: 0 });
    MockModel.countDocuments = jest.fn().mockResolvedValue(0);
    MockModel.create = jest.fn().mockResolvedValue({
      _id: `mock-${name.toLowerCase()}-id`,
      save: jest.fn().mockResolvedValue(true)
    });
    MockModel.updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    MockModel.updateMany = jest.fn().mockResolvedValue({ modifiedCount: 0 });

    return MockModel;
  };

  return {
    Message: createMockModel('Message'),
    Session: createMockModel('Session'),
    Template: createMockModel('Template')
  };
});

// Mock WhatsApp Web.js
jest.mock('whatsapp-web.js', () => ({
  Client: jest.fn().mockImplementation(() => ({
    initialize: jest.fn().mockResolvedValue(undefined),
    destroy: jest.fn().mockResolvedValue(undefined),
    sendMessage: jest.fn().mockResolvedValue({ 
      id: { _serialized: 'mock-message-id' },
      ack: 1
    }),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
    getState: jest.fn().mockReturnValue('CONNECTED'),
    logout: jest.fn().mockResolvedValue(undefined),
    info: { wid: { user: '628123456789' } }
  })),
  LocalAuth: jest.fn(),
  MessageMedia: jest.fn(),
  MessageAck: {
    ACK_ERROR: -1,
    ACK_PENDING: 0,
    ACK_SERVER: 1,
    ACK_DEVICE: 2,
    ACK_READ: 3,
    ACK_PLAYED: 4
  }
}));

/**
 * Helper function to create a mock RequestWithCorrelation
 */
export const createMockRequestWithCorrelation = (overrides: Partial<RequestWithCorrelation> = {}): RequestWithCorrelation => {
  const mockRequest = {
    correlationId: 'test-correlation-id',
    params: {},
    query: {},
    body: {},
    headers: {},
    method: 'GET',
    url: '/',
    ...overrides
  } as RequestWithCorrelation;
  
  return mockRequest;
};

/**
 * Helper function to create a mock Response
 */
export const createMockResponse = (): Response => {
  const mockResponse = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis()
  } as unknown as Response;
  
  return mockResponse;
};

/**
 * Global test setup - runs before all tests
 */
beforeAll(async () => {
  // Create in-memory MongoDB instance for tests
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  
  // Connect to the in-memory database
  await mongoose.connect(mongoUri);
  
  // Suppress console output during tests
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

/**
 * Clean up after each test
 */
afterEach(async () => {
  // Clear all collections after each test
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    const collection = collections[key];
    await collection.deleteMany({});
  }
});

/**
 * Global test teardown - runs after all tests
 */
afterAll(async () => {
  // Close database connection
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  
  // Stop the in-memory MongoDB server
  await mongoServer.stop();
  
  // Restore console methods
  jest.restoreAllMocks();
});

/**
 * Test timeout configuration
 */
jest.setTimeout(30000); // 30 seconds for tests that might involve external services
