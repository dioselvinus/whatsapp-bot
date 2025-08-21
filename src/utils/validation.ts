/**
 * Validation utilities using Joi
 *
 * @fileoverview Validation schemas and middleware for API requests.
 * Provides comprehensive validation for all DTOs and request parameters.
 */

import Joi from 'joi';
import { Request, Response, NextFunction } from 'express';
import { MessageStatus, RequestWithCorrelation } from '../types/index';
import { Logger } from './logger';

/**
 * Validation schemas for different request types
 */
export const validationSchemas = {
  /**
   * Schema for sending a message
   */
  sendMessage: Joi.object({
    to: Joi.string()
      .pattern(/^(62)\d{8,13}$/)
      .required()
      .custom((value: string) => {
        return value.endsWith('@c.us') ? value : `${value}@c.us`;
      })
      .messages({
        'string.pattern.base': 'Recipient must be a valid Indonesian phone number starting with 62 (e.g., 6281234567890)'
      }),
    text: Joi.string()
      .min(1)
      .max(4096)
      .required()
      .messages({
        'string.min': 'Message text cannot be empty',
        'string.max': 'Message text cannot exceed 4096 characters'
      }),
    sessionId: Joi.string()
      .optional(),
    correlationId: Joi.string()
      .max(255)
      .optional(),
    templateId: Joi.string()
      .uuid()
      .optional(),
    templateVariables: Joi.object()
      .pattern(Joi.string(), Joi.string())
      .optional()
  }),

  /**
   * Schema for creating a session
   */
  createSession: Joi.object({
    sessionId: Joi.string()
      .optional(),
    webhookUrl: Joi.string()
      .uri()
      .optional(),
    webhookSecret: Joi.string()
      .allow('', null)
      .trim()
      .max(512)
      .optional(),
    webhookEvents: Joi.array()
      .items(Joi.string().trim())
      .optional(),
    metadata: Joi.object()
      .unknown(true)
      .optional()
  }),

  /**
   * Schema for setting or replacing a session webhook configuration
   */
  sessionWebhook: Joi.object({
    webhookUrl: Joi.string()
      .uri({ scheme: ['http', 'https'] })
      .trim()
      .required()
      .messages({ 'string.uri': 'webhookUrl must be a valid http(s) URL', 'any.required': 'webhookUrl is required' }),
    webhookSecret: Joi.string()
      .allow('', null)
      .trim()
      .max(512)
      .optional()
      .messages({ 'string.max': 'webhookSecret must not exceed 512 characters' }),
    webhookEvents: Joi.array()
      .items(Joi.string().trim())
      .optional(),
    // Optional per-session TLS configuration for webhook endpoint
    webhookCaPem: Joi.string()
      .allow('', null)
      .trim()
      .max(20000)
      .optional()
      .messages({ 'string.max': 'webhookCaPem is too large' }),
    webhookSslSkipVerify: Joi.boolean()
      .optional()
      .messages({ 'boolean.base': 'webhookSslSkipVerify must be a boolean' })
  }),

  /**
   * Schema for patching (partial) session webhook configuration
   */
  updateSessionWebhook: Joi.object({
    webhookUrl: Joi.string()
      .uri({ scheme: ['http', 'https'] })
      .trim()
      .optional()
      .messages({ 'string.uri': 'webhookUrl must be a valid http(s) URL' }),
    webhookSecret: Joi.string()
      .allow('', null)
      .trim()
      .max(512)
      .optional()
      .messages({ 'string.max': 'webhookSecret must not exceed 512 characters' }),
    webhookEvents: Joi.array()
      .items(Joi.string().trim())
      .optional(),
    webhookCaPem: Joi.string()
      .allow('', null)
      .trim()
      .max(20000)
      .optional(),
    webhookSslSkipVerify: Joi.boolean().optional()
  }),

  /**
   * Schema for getting message history
   */
  getMessageHistory: Joi.object({
    sessionId: Joi.string()
      .optional(),
    to: Joi.string()
      .pattern(/^\d{10,15}@c\.us$/)
      .optional(),
    status: Joi.string()
      .valid(...Object.values(MessageStatus))
      .optional(),
    startDate: Joi.string()
      .isoDate()
      .optional(),
    endDate: Joi.string()
      .isoDate()
      .optional(),
    page: Joi.number()
      .integer()
      .min(1)
      .default(1),
    limit: Joi.number()
      .integer()
      .min(1)
      .max(100)
      .default(20),
    sortBy: Joi.string()
      .valid('sentAt', 'status', 'to')
      .default('sentAt'),
    sortOrder: Joi.string()
      .valid('asc', 'desc')
      .default('desc')
  }),

  /**
   * Schema for creating a template
   */
  createTemplate: Joi.object({
    name: Joi.string()
      .min(1)
      .max(255)
      .required(),
    content: Joi.string()
      .min(1)
      .max(4096)
      .required(),
    description: Joi.string()
      .max(1000)
      .optional(),
    category: Joi.string()
      .valid('otp', 'notification', 'alert', 'reminder', 'general')
      .required(),
    variables: Joi.array().items(
      Joi.object({
        name: Joi.string()
          .min(1)
          .max(50)
          .required(),
        type: Joi.string()
          .valid('string', 'number', 'date')
          .required(),
        required: Joi.boolean()
          .required(),
        description: Joi.string()
          .max(255)
          .optional(),
        defaultValue: Joi.string()
          .max(255)
          .optional(),
        pattern: Joi.string()
          .max(255)
          .optional()
      })
    ).optional()
  }),

  /**
   * Schema for updating a template
   */
  updateTemplate: Joi.object({
    name: Joi.string()
      .min(1)
      .max(255)
      .optional(),
    content: Joi.string()
      .min(1)
      .max(4096)
      .optional(),
    description: Joi.string()
      .max(1000)
      .optional(),
    category: Joi.string()
      .valid('otp', 'notification', 'alert', 'reminder', 'general')
      .optional(),
    variables: Joi.array().items(
      Joi.object({
        name: Joi.string()
          .min(1)
          .max(50)
          .required(),
        type: Joi.string()
          .valid('string', 'number', 'date')
          .required(),
        required: Joi.boolean()
          .required(),
        description: Joi.string()
          .max(255)
          .optional(),
        defaultValue: Joi.string()
          .max(255)
          .optional(),
        pattern: Joi.string()
          .max(255)
          .optional()
      })
    ).optional(),
    isActive: Joi.boolean()
      .optional()
  }),

  /**
   * Schema for UUID parameter validation
   */
  uuidParam: Joi.object({
    id: Joi.string()
      .uuid()
      .required()
  }),

  /**
   * Schema for pagination query parameters
   */
  pagination: Joi.object({
    page: Joi.number()
      .integer()
      .min(1)
      .default(1),
    limit: Joi.number()
      .integer()
      .min(1)
      .max(100)
      .default(20)
  })
};

/**
 * Validation middleware factory
 */
export const validate = (schema: Joi.ObjectSchema, source: 'body' | 'query' | 'params' = 'body') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const correlationId = (req as RequestWithCorrelation).correlationId;

    try {
      const dataToValidate = source === 'body' ? req.body :
                           source === 'query' ? req.query : req.params;

      const { error, value } = schema.validate(dataToValidate, {
        abortEarly: false,
        stripUnknown: true,
        allowUnknown: false
      });

      if (error) {
        const validationErrors = error.details.map((detail: Joi.ValidationErrorItem) => ({
          field: detail.path.join('.'),
          message: detail.message,
          value: detail.context?.value
        }));

        res.status(400).json({
          success: false,
          error: 'Validation failed',
          errors: validationErrors,
          correlationId,
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Replace the source data with validated and sanitized data
      if (source === 'body') {
        req.body = value;
      } else if (source === 'query') {
        req.query = value;
      } else {
        req.params = value;
      }

      next();
    } catch (err) {
      const logger = Logger.getInstance();
      logger.error('Validation middleware error:', err, { correlationId });
      res.status(500).json({
        success: false,
        error: 'Internal validation error',
        correlationId,
        timestamp: new Date().toISOString()
      });
    }
  };
};

/**
 * Specific validation middleware for common use cases
 */
export const validateSendMessage = validate(validationSchemas.sendMessage, 'body');
export const validateCreateSession = validate(validationSchemas.createSession, 'body');
export const validateGetMessageHistory = validate(validationSchemas.getMessageHistory, 'query');
export const validateCreateTemplate = validate(validationSchemas.createTemplate, 'body');
export const validateUpdateTemplate = validate(validationSchemas.updateTemplate, 'body');
export const validatePagination = validate(validationSchemas.pagination, 'query');
export const validateSessionWebhook = validate(validationSchemas.sessionWebhook, 'body');
export const validateUpdateSessionWebhook = validate(validationSchemas.updateSessionWebhook, 'body');

// UUID parameter validation - simplified for path parameters
export const validateUuidParam = (req: Request, res: Response, next: NextFunction): void => {
  const { id } = req.params;

  if (!ValidationUtils.isValidUuid(id)) {
    res.status(400).json({
      success: false,
      error: 'Invalid UUID format',
      correlationId: (req as RequestWithCorrelation).correlationId,
      timestamp: new Date().toISOString()
    });
    return;
  }

  next();
};

/**
 * Custom validation functions
 */
export class ValidationUtils {
  /**
   * Validate WhatsApp phone number format
   */
  public static isValidWhatsAppNumber(phoneNumber: string): boolean {
    return /^\d{10,15}@c\.us$/.test(phoneNumber);
  }

  /**
   * Validate UUID format
   */
  public static isValidUuid(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  /**
   * Validate ISO date string
   */
  public static isValidIsoDate(dateString: string): boolean {
    const date = new Date(dateString);
    return date instanceof Date && !isNaN(date.getTime()) && date.toISOString() === dateString;
  }

  /**
   * Sanitize text input (remove potentially harmful content)
   */
  public static sanitizeText(text: string): string {
    return text
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1f\x7f-\x9f]/g, '') // Remove control characters
      .trim()
      .substring(0, 4096); // Limit length
  }

  /**
   * Validate template variables against template definition
   * Optimized for performance and reduced cyclomatic complexity
   */
  public static validateTemplateVariables(
    variables: Record<string, string>,
    templateDefinition: Array<{
      name: string;
      type: 'string' | 'number' | 'date';
      required: boolean;
      pattern?: string;
    }>
  ): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];
    const definitionMap = new Map(templateDefinition.map(def => [def.name, def]));

    // Validate required variables and existing values
    for (const varDef of templateDefinition) {
      const value = variables[varDef.name];

      if (varDef.required && !value) {
        errors.push(`Required variable '${varDef.name}' is missing`);
        continue;
      }

      if (!value) continue;

      // Optimized type validation using validator map
      const typeError = this.validateVariableType(value, varDef.type, varDef.name);
      if (typeError) errors.push(typeError);

      // Pattern validation
      if (varDef.pattern && !new RegExp(varDef.pattern).test(value)) {
        errors.push(`Variable '${varDef.name}' does not match required pattern`);
      }
    }

    // Check for unexpected variables
    const unexpectedVars = Object.keys(variables).filter(varName => !definitionMap.has(varName));
    unexpectedVars.forEach(varName => {
      errors.push(`Unexpected variable '${varName}'`);
    });

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Optimized type validation helper to reduce cyclomatic complexity
   */
  private static validateVariableType(value: string, type: string, varName: string): string | null {
    const validators: Record<string, () => string | null> = {
      number: (): string | null => isNaN(Number(value)) ? `Variable '${varName}' must be a number` : null,
      date: (): string | null => !this.isValidIsoDate(value) ? `Variable '${varName}' must be a valid ISO date` : null,
      string: (): string | null => null // strings are always valid
    };

    return validators[type]?.() || null;
  }
}

/**
 * Error class for validation errors
 */
export class ValidationError extends Error {
  public readonly statusCode = 400;
  public readonly errors: Array<{
    field: string;
    message: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    value?: any;
  }>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(errors: Array<{ field: string; message: string; value?: any }>) {
    super('Validation failed');
    this.name = 'ValidationError';
    this.errors = errors;
  }
}
