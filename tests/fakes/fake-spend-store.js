// Fake SpendStore for B2: only getReserved is real. The A2 store replaces this one.

const keyOf = ({ payer, network, asset }) => [payer, network, asset].map((part) => part.toLowerCase()).join('|')

/**
 * @param {Array<{ payer: string, network: string, asset: string, amount: bigint }>} [reservations] Open reservations.
 */
export function createFakeSpendStore (reservations = []) {
  return {
    getReserved: async (query) => reservations
      .filter((reservation) => keyOf(reservation) === keyOf(query))
      .reduce((total, reservation) => total + reservation.amount, 0n)
  }
}
