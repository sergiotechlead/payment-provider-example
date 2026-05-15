import {
  AuthorizationRequest,
  AuthorizationResponse,
  CancellationRequest,
  CancellationResponse,
  Cancellations,
  PaymentProvider,
  RefundRequest,
  RefundResponse,
  SettlementRequest,
  SettlementResponse,
} from '@vtex/payment-provider'
import { VBase } from '@vtex/api'

import { randomString } from './utils'
import { executeAuthorization } from './flow'

const authorizationsBucket = 'authorizations'

const persistAuthorizationResponse = async (
  vbase: VBase,
  resp: AuthorizationResponse
) => vbase.saveJSON(authorizationsBucket, resp.paymentId, resp)

const getPersistedAuthorizationResponse = async (
  vbase: VBase,
  req: AuthorizationRequest
) =>
  vbase.getJSON<AuthorizationResponse | undefined>(
    authorizationsBucket,
    req.paymentId,
    true
  )

export default class PaymentConnector extends PaymentProvider {
  private async saveAndRetry(
    req: AuthorizationRequest,
    resp: AuthorizationResponse
  ) {
    await persistAuthorizationResponse(this.context.clients.vbase, resp)
    this.callback(req, resp)
  }

  public async authorize(
    authorization: AuthorizationRequest
  ): Promise<AuthorizationResponse> {
    const persistedResponse = await getPersistedAuthorizationResponse(
      this.context.clients.vbase,
      authorization
    )

    if (persistedResponse !== undefined && persistedResponse !== null) {
      return persistedResponse
    }

    return executeAuthorization(authorization, (response: any) =>
      this.saveAndRetry(authorization, response)
    )
  }

  public async cancel(
    cancellation: CancellationRequest
  ): Promise<CancellationResponse> {
    if (!cancellation.requestId) {
      return Cancellations.manual(cancellation, {
        code: 'cancel-manually',
        message: 'Cancellation requires manual intervention',
      })
    }

    return Cancellations.approve(cancellation, {
      cancellationId: randomString(),
      message: 'Cancellation approved',
    })
  }

  public async refund(refund: RefundRequest): Promise<RefundResponse> {
    const isManual =
      refund.merchantSettings?.find(s => s.name === 'refundType')?.value ===
      'manual'

    const requiresManual = isManual || refund.value > 1000

    if (requiresManual) {
      return {
        paymentId: refund.paymentId,
        refundId: null,
        value: refund.value,
        requestId: refund.requestId,
        code: 'refund-manually',
        message: 'Refund requires manual intervention',
      }
    }

    return {
      paymentId: refund.paymentId,
      refundId: randomString(),
      value: refund.value,
      requestId: refund.requestId,
      code: 'APPROVED',
      message: 'Refund approved',
    }
  }

  public async settle(
    settlement: SettlementRequest
  ): Promise<SettlementResponse> {
    if (settlement.value > 1_000_000) {
      return {
        paymentId: settlement.paymentId,
        settleId: null,
        value: settlement.value,
        requestId: settlement.requestId,
        code: 'DENIED',
        message: 'Settlement value exceeds maximum allowed',
      }
    }

    return {
      paymentId: settlement.paymentId,
      settleId: randomString(),
      value: settlement.value,
      requestId: settlement.requestId,
      code: 'APPROVED',
      message: 'Settlement approved',
    }
  }

  public inbound: undefined
}
