// Fake of the `X402Protocol` base class. Jest maps `@tetherto/wdk-wallet/protocols` to it: the published `@tetherto/wdk-wallet` does not have that class yet.

export class X402Protocol {
  constructor (account, config = {}) {
    this._account = account
    this._config = config
  }

  async authorizePayment (request) {
    throw new Error('Not implemented: authorizePayment(request)')
  }
}
