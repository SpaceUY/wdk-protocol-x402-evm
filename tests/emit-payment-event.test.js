import { emitPaymentEvent } from '../src/events/emit-payment-event.js'

const event = { type: 'settled', paymentId: 'pay-1', network: 'eip155:84532', assetId: 'USDC', amount: 20_000n, txHash: '0xabc' }

describe('emitPaymentEvent', () => {
  test('hands the event to the callback', async () => {
    const received = []

    await emitPaymentEvent((e) => { received.push(e) }, event)

    expect(received).toEqual([event])
  })

  test('passes the reason of a pending event', async () => {
    const received = []
    const pending = { type: 'pending', paymentId: 'pay-1', reason: 'The response has no readable receipt' }

    await emitPaymentEvent((e) => { received.push(e) }, pending)

    expect(received).toEqual([pending])
  })

  test('does nothing without a callback', async () => {
    await expect(emitPaymentEvent(undefined, event)).resolves.toBeUndefined()
  })

  test('waits for an async callback', async () => {
    let done = false

    await emitPaymentEvent(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); done = true }, event)

    expect(done).toBe(true)
  })

  test('swallows an error thrown by the callback', async () => {
    await expect(emitPaymentEvent(() => { throw new Error('boom') }, event)).resolves.toBeUndefined()
  })

  test('swallows a rejection from an async callback', async () => {
    await expect(emitPaymentEvent(async () => { throw new Error('boom') }, event)).resolves.toBeUndefined()
  })

  test('only passes the fields of PaymentEvent, never a signature or a URL', async () => {
    const received = []
    const leaky = { ...event, signature: '0xsecret', url: 'https://seller.example/report?token=s3cret', privateKey: '0xkey' }

    await emitPaymentEvent((e) => { received.push(e) }, leaky)

    expect(received[0]).toEqual(event)
    expect(Object.keys(received[0])).not.toEqual(expect.arrayContaining(['signature']))
    expect(JSON.stringify(received[0], (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toMatch(/secret|s3cret|0xkey/)
  })

  test('omits the fields that are undefined', async () => {
    const received = []

    await emitPaymentEvent((e) => { received.push(e) }, { type: 'pending', paymentId: 'pay-1', txHash: undefined })

    expect(Object.keys(received[0])).toEqual(['type', 'paymentId'])
  })

  test('a callback that changes the event does not change the caller object', async () => {
    const original = { ...event }

    await emitPaymentEvent((e) => { e.amount = 1n }, original)

    expect(original).toEqual(event)
  })
})
