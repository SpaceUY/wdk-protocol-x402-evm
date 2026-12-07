// Fake of `X402Protocol` (C1). Jest maps `@tetherto/wdk-wallet/protocols` to it until C1 is published.

export class X402Protocol {
  constructor (account, config = {}) {
    this._account = account
    this._config = config
  }

  async authorizePayment (request) {
    throw new Error('Not implemented: authorizePayment(request)')
  }
}
