// npm shows the README that goes inside the tarball: pack with docs/npm-readme.md as README.md, then put the repo README back.
import { copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const backup = join(tmpdir(), 'wdk-protocol-x402-evm-README.md')

if (process.argv[2] === 'use') {
  copyFileSync('README.md', backup)
  copyFileSync('docs/npm-readme.md', 'README.md')
} else {
  copyFileSync(backup, 'README.md')
}
