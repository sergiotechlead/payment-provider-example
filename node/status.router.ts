const APP_VERSION = '1.0.0'

export const statusRouter = {
  status: async (ctx: any) => {
    ctx.status = 200
    ctx.body = {
      status: 'healthy',
      version: APP_VERSION,
      name: 'payment-provider-protocol',
      timestamp: new Date().toISOString(),
      memoryUsage: process.memoryUsage(),
      uptime: process.uptime(),
      environment: process.env.VTEX_ENV ?? 'development',
    }
  },
}
