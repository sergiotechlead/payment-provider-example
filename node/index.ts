import { PaymentProviderService } from '@vtex/payment-provider'

import PaymentConnector from './connector'
import { swaggerRouter } from './swagger'
import { statusRouter } from './status.router'
import { installmentsRouter } from './installments.router'

export default new PaymentProviderService({
  connector: PaymentConnector,
  routes: {
    ...swaggerRouter,
    ...statusRouter,
    ...installmentsRouter,
  },
})
