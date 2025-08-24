/**
 * Swagger configuration for WhatsApp Private Messaging Service API
 * 
 * @fileoverview Configures Swagger UI and documentation for the API
 */

import swaggerJsdoc from 'swagger-jsdoc';
import { Application, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import path from 'path';
import fs from 'fs';
import * as yaml from 'js-yaml';

/**
 * Swagger JSDoc options for API documentation
 */
const swaggerOptions: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'WhatsApp Private Messaging Service API',
      version: '2.1.0',
      description: 'A highly focused and robust WhatsApp service designed exclusively for sending private 1:1 messages (OTP & Notifications)',
      contact: {
        name: 'Phiraka R&D Team',
        email: 'support@phiraka.com'
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT'
      }
    },
    servers: [
      {
        url: '/api/v1',
        description: 'API v1'
      }
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key',
          description: 'API key for authentication. Required for all protected endpoints.'
        }
      }
    }
  },
  apis: [
    path.join(process.cwd(), 'src/routes/*.ts'),
    path.join(process.cwd(), 'src/controllers/*.ts'),
    path.join(process.cwd(), 'src/dto/*.ts')
  ]
};

/**
 * Load OpenAPI specification from YAML file
 */
function loadOpenAPISpec(): object {
  try {
    const openApiPath = path.join(process.cwd(), 'docs/openapi.yaml');
    const fileContents = fs.readFileSync(openApiPath, 'utf8');
    return yaml.load(fileContents) as object;
  } catch (error) {
    console.warn('Could not load OpenAPI YAML file, falling back to JSDoc generation:', error);
    return swaggerJsdoc(swaggerOptions);
  }
}

/**
 * Swagger UI options
 */
const swaggerUiOptions: swaggerUi.SwaggerUiOptions = {
  customCss: `
    .swagger-ui .topbar { display: none; }
    .swagger-ui .info { margin: 20px 0; }
    .swagger-ui .scheme-container { margin: 20px 0; }
  `,
  customSiteTitle: 'WhatsApp Private Messaging Service API',
  customfavIcon: '/favicon.ico',
  swaggerOptions: {
    persistAuthorization: true,
    displayRequestDuration: true,
    docExpansion: 'list',
    filter: true,
    showRequestHeaders: true,
    tryItOutEnabled: true
  }
};

/**
 * Setup Swagger documentation for the Express app
 * 
 * @param app Express application instance
 */
export function setupSwagger(app: Application): void {
  // Load the OpenAPI specification
  const openApiSpec = loadOpenAPISpec();
  
  // Serve Swagger UI at /docs
  app.use('/docs', swaggerUi.serve);
  app.get('/docs', swaggerUi.setup(openApiSpec, swaggerUiOptions));
  
  // Serve raw OpenAPI spec as JSON at /docs/json
  app.get('/docs/json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(openApiSpec);
  });
  
  // Serve raw OpenAPI spec as YAML at /docs/yaml
  app.get('/docs/yaml', (_req: Request, res: Response) => {
    try {
      const yamlString = yaml.dump(openApiSpec);
      res.setHeader('Content-Type', 'text/yaml');
      res.send(yamlString);
    } catch (error) {
      res.status(500).json({ error: 'Failed to convert spec to YAML' });
    }
  });
  
  console.log('📚 Swagger UI available at: /docs');
  console.log('📄 OpenAPI JSON spec available at: /docs/json');
  console.log('📄 OpenAPI YAML spec available at: /docs/yaml');
}

export default setupSwagger;
