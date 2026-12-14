# Verification

What was run to check the module. The [README](../README.md) shows what it does.

<table>
  <tr>
    <td><strong>Module tests</strong></td>
    <td>10 suites, 276 tests</td>
  </tr>
  <tr>
    <td><strong>Native, controlled</strong></td>
    <td>In <code>wdk-x402-demo</code>: 3 suites, 8 tests with real Core, <code>wdk-policies</code>, an EVM account and SQLite. They cover policy rejections, default-deny, the unregistered protocol, and the no-policies mode.</td>
  </tr>
  <tr>
    <td><strong>Base Sepolia</strong></td>
    <td>On 2026-12-11, the three demo clients each settled two payments of 0.02 USDC with the public facilitator and blocked their third attempt with <code>DAILY_BUDGET_EXCEEDED</code>; a rerun with the same store produced zero new signatures. The <a href="https://github.com/SpaceUY/wdk-x402-demo/blob/main/docs/evidence.md"><code>wdk-x402-demo</code> evidence page</a> lists the transaction hashes.</td>
  </tr>
  <tr>
    <td><strong>Packaging and native runtime</strong></td>
    <td>The three WDK forks and the module were installed from packed tarballs, with a single copy of <code>@tetherto/wdk-wallet</code> (1.0.0-beta.28). With the real <code>X402ProtocolEvm</code> on Node 22.23.5, Node 24.22.3, and Bare 1.39.0, an allowed payment signed once, and a signature denied by policy returned <code>POLICY_DENIED</code> with zero signatures and the reservation released.</td>
  </tr>
</table>

```bash
npm ci
npm test
npm run lint
npm run build:types
```
