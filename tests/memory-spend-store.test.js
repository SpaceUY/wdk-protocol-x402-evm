import { createMemorySpendStore } from '../src/budget/create-memory-spend-store.js'
import { runSpendStoreConformance } from './spend-store.conformance.js'

runSpendStoreConformance('memory', () => createMemorySpendStore())
