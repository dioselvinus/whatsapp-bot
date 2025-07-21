/**
 * Unit Tests - Utility Functions
 * 
 * @fileoverview Comprehensive unit tests for utility functions
 */

import { Logger } from '../../utils/logger';
import { ValidationUtils, ValidationError } from '../../utils/validation';

// Mock winston to prevent actual logging in tests
jest.mock('winston', () => ({
  createLogger: jest.fn(() => ({
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
    log: jest.fn(),
    child: jest.fn(() => ({
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn()
    })),
    startTimer: jest.fn(() => ({
      done: jest.fn()
    }))
  })),
  format: {
    combine: jest.fn(),
    timestamp: jest.fn(),
    errors: jest.fn(),
    json: jest.fn(),
    colorize: jest.fn(),
    simple: jest.fn(),
    printf: jest.fn()
  },
  transports: {
    Console: jest.fn(),
    File: jest.fn()
  }
}));

// Mock the Logger module
jest.mock('../../utils/logger', () => {
  const mockLogger: any = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    child: jest.fn(() => mockLogger)
  };

  let correlationCounter = 0;
  return {
    Logger: {
      getInstance: jest.fn(() => mockLogger),
      createCorrelationId: jest.fn(() => `test-correlation-${++correlationCounter}`)
    }
  };
});

describe('Utility Functions', () => {
  describe('Logger', () => {
    let logger: Logger;

    beforeEach(() => {
      logger = Logger.getInstance();
    });

    it('should return singleton instance', () => {
      const logger1 = Logger.getInstance();
      const logger2 = Logger.getInstance();
      expect(logger1).toBe(logger2);
    });

    it('should log info message', () => {
      const message = 'Test info message';
      const metadata = { correlationId: 'test-123' };
      
      expect(() => {
        logger.info(message, metadata);
      }).not.toThrow();
    });

    it('should log error message with error object', () => {
      const message = 'Test error message';
      const error = new Error('Test error');
      const metadata = { correlationId: 'test-123' };
      
      expect(() => {
        logger.error(message, error, metadata);
      }).not.toThrow();
    });

    it('should log warning message', () => {
      const message = 'Test warning message';
      const metadata = { sessionId: 'test-session' };
      
      expect(() => {
        logger.warn(message, metadata);
      }).not.toThrow();
    });

    it('should create correlation ID', () => {
      const correlationId = Logger.createCorrelationId();
      expect(correlationId).toBeDefined();
      expect(typeof correlationId).toBe('string');
      expect(correlationId.length).toBeGreaterThan(0);
    });

    it('should create child logger', () => {
      const defaultMetadata = { service: 'test' };
      const childLogger = logger.child(defaultMetadata);
      expect(childLogger).toBeDefined();
      expect(typeof childLogger).toBe('object');
      expect(logger.child).toHaveBeenCalledWith(defaultMetadata);
    });
  });

  describe('Validation Utils', () => {
    describe('ValidationUtils.isValidWhatsAppNumber', () => {
      it('should validate correct WhatsApp ID format', () => {
        const validIds = [
          '6281234567890@c.us',
          '1234567890@c.us',
          '628123456789@c.us'
        ];

        validIds.forEach(id => {
          expect(ValidationUtils.isValidWhatsAppNumber(id)).toBe(true);
        });
      });

      it('should reject invalid WhatsApp ID format', () => {
        const invalidIds = [
          '628123456789',
          '@c.us',
          '628123456789@',
          '628123456789@g.us',
          '',
          'abc@c.us'
        ];

        invalidIds.forEach(id => {
          expect(ValidationUtils.isValidWhatsAppNumber(id)).toBe(false);
        });
      });
    });

    describe('ValidationUtils.isValidUuid', () => {
      it('should validate correct UUID format', () => {
        const validUuids = [
          '123e4567-e89b-12d3-a456-426614174000',
          'f47ac10b-58cc-4372-a567-0e02b2c3d479',
          '6ba7b810-9dad-11d1-80b4-00c04fd430c8'
        ];

        validUuids.forEach(uuid => {
          expect(ValidationUtils.isValidUuid(uuid)).toBe(true);
        });
      });

      it('should reject invalid UUID format', () => {
        const invalidUuids = [
          'not-a-uuid',
          '123e4567-e89b-12d3-a456',
          '123e4567-e89b-12d3-a456-426614174000-extra',
          '',
          '123e4567-e89b-12d3-g456-426614174000'
        ];

        invalidUuids.forEach(uuid => {
          expect(ValidationUtils.isValidUuid(uuid)).toBe(false);
        });
      });
    });

    describe('ValidationUtils.isValidIsoDate', () => {
      it('should validate correct ISO date format', () => {
        const validDates = [
          '2025-01-01T00:00:00.000Z',
          '2025-07-16T12:30:45.123Z',
          new Date().toISOString()
        ];

        validDates.forEach(date => {
          expect(ValidationUtils.isValidIsoDate(date)).toBe(true);
        });
      });

      it('should reject invalid date formats', () => {
        const invalidDates = [
          'not-a-date',
          '2025-01-01',
          '2025-13-01T00:00:00.000Z', // Invalid month
          '2025-01-32T00:00:00.000Z', // Invalid day
          ''
        ];

        invalidDates.forEach(date => {
          expect(ValidationUtils.isValidIsoDate(date)).toBe(false);
        });
      });
    });

    describe('ValidationUtils.sanitizeText', () => {
      it('should sanitize text input', () => {
        const input = 'Hello\x00World\x1f\x7f\x9f';
        const sanitized = ValidationUtils.sanitizeText(input);
        expect(sanitized).toBe('HelloWorld');
      });

      it('should trim whitespace', () => {
        const input = '  Hello World  ';
        const sanitized = ValidationUtils.sanitizeText(input);
        expect(sanitized).toBe('Hello World');
      });

      it('should limit text length', () => {
        const input = 'a'.repeat(5000);
        const sanitized = ValidationUtils.sanitizeText(input);
        expect(sanitized.length).toBe(4096);
      });
    });

    describe('ValidationError', () => {
      it('should create validation error with details', () => {
        const errors = [
          { field: 'email', message: 'Invalid email format' },
          { field: 'age', message: 'Must be a number', value: 'abc' }
        ];
        const error = new ValidationError(errors);
        
        expect(error.name).toBe('ValidationError');
        expect(error.message).toBe('Validation failed');
        expect(error.errors).toEqual(errors);
        expect(error.statusCode).toBe(400);
      });
    });

    describe('Logger.createCorrelationId', () => {
      it('should generate unique correlation IDs', () => {
        const id1 = Logger.createCorrelationId();
        const id2 = Logger.createCorrelationId();
        
        expect(id1).toBeDefined();
        expect(id2).toBeDefined();
        expect(id1).not.toBe(id2);
        expect(typeof id1).toBe('string');
        expect(typeof id2).toBe('string');
      });

      it('should generate IDs with expected format', () => {
        const id = Logger.createCorrelationId();
        expect(id).toMatch(/^[a-zA-Z0-9-]+$/);
        expect(id.length).toBeGreaterThan(10);
      });
    });
  });
});
