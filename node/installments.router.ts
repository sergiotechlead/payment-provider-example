import { json } from 'co-body'
import { VBase } from '@vtex/api'

export const installmentsRouter = {
  installments: async (ctx: any) => {
    if (ctx.method === 'POST') {
      const body = await json(ctx.req)
      const { paymentId, returnUrl, installments } = body as {
        paymentId: string
        returnUrl: string
        installments: string
      }

      const vbase: VBase = ctx.clients.vbase

      await vbase.saveJSON(paymentId, 'installments', {
        installments,
        savedAt: new Date().toISOString(),
      })

      ctx.redirect(returnUrl)
    } else {
      const { paymentId, returnUrl } = ctx.query as {
        paymentId: string
        returnUrl: string
      }

      ctx.status = 200
      ctx.type = 'text/html'
      ctx.body = renderForm(paymentId, returnUrl)
    }
  },
}

function renderForm(paymentId: string, returnUrl: string): string {
  const action =
    '/v1/payment-provider-protocol/installments'

  return `<!DOCTYPE html>
<html>
<head>
  <title>Select Installments</title>
  <meta charset="utf-8">
  <style>
    body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; background: #f5f5f5; }
    .container { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); text-align: center; min-width: 300px; }
    select, button { margin: 1rem; padding: 0.5rem 1rem; font-size: 1rem; }
    button { background: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer; }
    button:hover { background: #0056b3; }
  </style>
</head>
<body>
  <div class="container">
    <h2>Select number of installments</h2>
    <form method="POST" action="${action}">
      <input type="hidden" name="paymentId" value="${paymentId}">
      <input type="hidden" name="returnUrl" value="${returnUrl}">
      <select name="installments">
        <option value="1">1x (No interest)</option>
        <option value="2">2x</option>
        <option value="3">3x</option>
        <option value="6">6x</option>
        <option value="12">12x</option>
      </select><br>
      <button type="submit">Confirm &amp; Continue</button>
    </form>
  </div>
</body>
</html>`
}
