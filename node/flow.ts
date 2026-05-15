import {
  isCardAuthorization,
  isTokenizedCard,
  AuthorizationRequest,
  AuthorizationResponse,
  Authorizations,
} from '@vtex/payment-provider'

import { luhn, randomString } from './utils'

const COUNTRY_ACQUIRER: Record<string, string> = {
  BRA: 'Cielo',
  CHL: 'Transbank',
  ARG: 'Prisma',
  COL: 'Bancocolombia',
  PER: 'VisaNet',
}

type Retry = (response: AuthorizationResponse) => void

export const executeAuthorization = (
  request: AuthorizationRequest,
  retry: Retry
): AuthorizationResponse => {
  const merchantSettings = (request as any).merchantSettings as
    | Array<{ name: string; value: string }>
    | undefined

  const country =
    merchantSettings?.find(s => s.name === 'countryOfOperation')?.value ?? 'BRA'

  const acquirer = COUNTRY_ACQUIRER[country] ?? 'TestAcquirer'

  // Redirect payment method (installments selector)
  if ((request as any).paymentMethod === 'myRedirectPaymentMethod') {

    const encodedReturn = encodeURIComponent((request as any).returnUrl ?? '')
    const redirectUrl = `https://paymentprovider--valtech.myvtex.com/v1/payment-provider-protocol/installments?paymentId=${request.paymentId}&returnUrl=${encodedReturn}`

    return Authorizations.redirect(request, {
      delayToCancel: 21600,
      redirectUrl,
      tid: randomString(),
    })
  }

  let cardNumber: string | null = null

  if (isCardAuthorization(request)) {
    const { card } = request
    cardNumber = isTokenizedCard(card) ? null : card.number
  }

  // VTEX Test Suite magic cards
  if (cardNumber === '4444333322221111') {
    return Authorizations.approve(request, {
      authorizationId: randomString(),
      nsu: randomString(),
      tid: randomString(),
      acquirer,
    })
  }

  if (cardNumber === '4444333322221112') {
    return Authorizations.deny(request, { tid: randomString(), acquirer })
  }

  if (cardNumber === '4222222222222224') {
    retry(
      Authorizations.approve(request, {
        authorizationId: randomString(),
        nsu: randomString(),
        tid: randomString(),
        acquirer,
      })
    )

    return Authorizations.pending(request, {
      delayToCancel: 21600,
      tid: randomString(),
    })
  }

  if (cardNumber === '4222222222222225') {
    retry(Authorizations.deny(request, { tid: randomString(), acquirer }))

    return Authorizations.pending(request, {
      delayToCancel: 21600,
      tid: randomString(),
    })
  }

  // Tokenized card → redirect flow (no number to validate)
  if (cardNumber === null) {

    const returnUrl = encodeURIComponent((request as any).returnUrl ?? '')
    const redirectUrl = `https://paymentprovider--valtech.myvtex.com/v1/payment-provider-protocol/installments?paymentId=${request.paymentId}&returnUrl=${returnUrl}`

    retry(
      Authorizations.approve(request, {
        authorizationId: randomString(),
        nsu: randomString(),
        tid: randomString(),
        acquirer,
      })
    )

    return Authorizations.redirect(request, {
      delayToCancel: 21600,
      redirectUrl,
      tid: randomString(),
    })
  }

  // Luhn validation for all other cards
  if (luhn(cardNumber)) {
    return Authorizations.approve(request, {
      authorizationId: randomString(),
      nsu: randomString(),
      tid: randomString(),
      acquirer,
    })
  }

  return Authorizations.deny(request, { tid: randomString(), acquirer })
}
