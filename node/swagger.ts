import swaggerJSDoc = require('swagger-jsdoc')

const APP_VERSION = '1.0.0'

const options: swaggerJSDoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Payment Provider Protocol API',
      version: APP_VERSION,
      description:
        'VTEX Payment Provider Protocol (PPP) implementation – simulates an acquirer with test suite support, redirect method, and async callbacks.',
    },
    servers: [
      {
        url: 'https://{workspace}--{account}.myvtex.com',
        description: 'VTEX IO workspace',
        variables: {
          account: { default: 'youraccount' },
          workspace: { default: 'master' },
        },
      },
    ],
    components: {
      securitySchemes: {
        appKey: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Provider-API-AppKey',
        },
        appToken: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Provider-API-AppToken',
        },
      },
      schemas: {
        PaymentAuthorizationRequest: {
          type: 'object',
          required: [
            'paymentId',
            'paymentMethod',
            'value',
            'currency',
            'installments',
            'callbackUrl',
            'miniCart',
          ],
          properties: {
            paymentId: {
              type: 'string',
              example: 'b5d3f1a2-8e4c-4b7d-9f6e-2a1c3e5d7b9f',
            },
            paymentMethod: { type: 'string', example: 'Visa' },
            value: { type: 'number', example: 100.0 },
            card: {
              type: 'object',
              properties: {
                number: {
                  type: 'string',
                  example: '4444333322221111',
                },
                holder: { type: 'string', example: 'John Doe' },
                expiration: {
                  type: 'object',
                  properties: {
                    month: { type: 'string' },
                    year: { type: 'string' },
                  },
                },
                csc: { type: 'string', example: '123' },
              },
            },
          },
        },
        AuthorizationResponse: {
          type: 'object',
          properties: {
            paymentId: { type: 'string' },
            status: {
              type: 'string',
              enum: ['approved', 'denied', 'undefined'],
            },
            authorizationId: { type: 'string', nullable: true },
            tid: { type: 'string' },
            nsu: { type: 'string' },
            acquirer: { type: 'string' },
            code: { type: 'string' },
            message: { type: 'string' },
            paymentUrl: { type: 'string', nullable: true },
          },
        },
        StatusResponse: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'healthy' },
            version: { type: 'string', example: '1.0.0' },
            name: { type: 'string' },
            timestamp: { type: 'string', format: 'date-time' },
            uptime: { type: 'number' },
            environment: { type: 'string' },
          },
        },
      },
    },
    security: [{ appKey: [], appToken: [] }],
  },
  apis: [],
}

const swaggerSpec = swaggerJSDoc(options)

export const swaggerRouter = {
  openapi: async (ctx: any) => {
    ctx.status = 200
    ctx.body = swaggerSpec
  },
  swaggerUi: async (ctx: any) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const indexPath = require.resolve('swagger-ui-dist/index.html')
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    let content: string = require('fs').readFileSync(indexPath, 'utf8')

    content = content.replace(
      'https://petstore.swagger.io/v2/swagger.json',
      '/v1/payment-provider-protocol/openapi.json'
    )

    ctx.type = 'text/html'
    ctx.body = content
  },
}
