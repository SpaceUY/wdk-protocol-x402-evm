# Compatibilidad y versiones

> **Documento interno de la Etapa 1.** Está en español (la sección del Safe, en inglés), usa los IDs de tareas del plan (A1, B1, C2, J1...) y registra lo que se probó en la fecha de cada sección. Para el estado actual, ver el [README](../README.md) y [verification.md](verification.md).

Este archivo lo comparten A1 (Dev 1, versiones de WDK) y B1 (Dev 2, SDK de x402). Cada tarea escribe su sección.

## WDK: Core, wallet-EVM y policies (A1)

Fecha: 2026-12-04. Autor: Dev 1.
Pregunta: con las versiones **publicadas en npm y sin modificar**, ¿una cuenta WDK firma una autorización EIP-3009 y una policy puede bloquear esa firma?
Respuesta: **sí**. Marcas: **[ejecutado]** = se corrió código y se vio el resultado. **[sin verificar]** = no se probó en A1.

### Versiones fijadas

Instaladas con `npm install --save-exact --ignore-scripts` en `compat/`. El `package-lock.json` fija el árbol completo.

| Paquete | Versión |
|---|---|
| `@tetherto/wdk` (Core) | `1.0.0-beta.24` |
| `@tetherto/wdk-wallet-evm` | `1.0.0-beta.29` |
| `@tetherto/wdk-policies` | `1.0.0-beta.3` |
| `@tetherto/wdk-wallet` (dependencia) | `1.0.0-beta.28`, una sola copia en el árbol |
| `viem` (solo para verificar la firma) | `2.58.10` |
| Node usado | `v22.13.0` |

Hasta el 2026-12-04 (A1) policies estaba en `1.0.0-beta.2`, igual que en los spikes SP1 a SP12. El 2026-12-08 (C2) se subió a `1.0.0-beta.3`, que es la que fija la Etapa 2 (tag `latest` en npm a esa fecha). Las demás versiones no cambiaron.

### Resultados [ejecutado]

Script: `compat/sign-and-deny.mjs`. Cómo correrlo:

```bash
cd compat
npm ci --ignore-scripts
node sign-and-deny.mjs   # imprime un reporte y "A1 OK"
```

| Criterio de A1 | Resultado |
|---|---|
| La cuenta tiene `getAddress`, `getTokenBalance` y `signTypedData` (el tipo `X402Account` de `src/types.js`) | Los tres existen |
| Con una policy que permite, la cuenta firma una autorización EIP-3009 válida | 1 firma. La firma se recupera a la dirección de la cuenta |
| Con una policy que deniega, no hay firma | **0 firmas** en la cuenta real |
| La causa del rechazo llega intacta | `PolicyViolationError` con `policyId: a1-spike` y `ruleName: deny-all-signatures` |

La cuenta es de una frase semilla aleatoria, el RPC apunta a `127.0.0.1:1` (no responde) y no hay fondos. Firmar no necesita red.

### Repetida con `wdk-policies@1.0.0-beta.3` (C2)

Fecha: 2026-12-08. Autor: Dev 1.
Pregunta: ¿A1 sigue pasando si se cambia **solo** `@tetherto/wdk-policies` de `1.0.0-beta.2` a `1.0.0-beta.3`?
Respuesta: **sí**, `A1 OK`. [ejecutado]

Cambio hecho en `compat/`: `npm install --save-exact --ignore-scripts @tetherto/wdk-policies@1.0.0-beta.3`. En el `package-lock.json` sale `bare-node-runtime@1.5.6` y no entra ningún paquete nuevo: `bare-wdk-runtime@3.0.2` ya estaba en el árbol por `wdk`, `wdk-wallet` y `wdk-wallet-evm`. Sigue habiendo una sola copia de `@tetherto/wdk-wallet` (`1.0.0-beta.28`).

| Criterio de A1 | Resultado con beta.3 |
|---|---|
| La cuenta tiene `getAddress`, `getTokenBalance` y `signTypedData` | Los tres existen |
| Con una policy que permite, la cuenta firma una autorización EIP-3009 válida | 1 firma. La firma se recupera a la dirección de la cuenta |
| Con una policy que deniega, no hay firma | **0 firmas** en la cuenta real |
| La causa del rechazo llega intacta | `PolicyViolationError` con `policyId: a1-spike` y `ruleName: deny-all-signatures` |

El reporte es igual al de beta.2, campo por campo, salvo la versión de policies. También da `A1 OK` con un `npm ci` limpio y con Node `22.13.0`, `22.23.5` y `24.22.3`.

Qué cambió entre beta.2 y beta.3 (código publicado del paquete):

- **Se puede nombrar una cuenta por dirección** en una policy `account`: `accounts: [{ address: '0x…' }]`. La dirección se lee solo si el wallet tiene una entrada así, y se guarda una vez por cuenta. Las policies de esta prueba son `project` y no cambian.
- `bare.js` usa `bare-wdk-runtime` en vez de `bare-node-runtime` (solo se carga en Bare).
- Sin cambios en `structuredClone`, en las exclusiones del proxy ni en los códigos y motivos de denegación.

### Qué tiene que saber el resto del equipo (B2, B4, B5)

- **`signTypedData` existe** en `wdk-wallet-evm@1.0.0-beta.29`. Se llama con `{ domain, types, message }` y devuelve la firma como texto hexadecimal.
- **La policy ve el mensaje completo.** Una condición recibe `args[0]` con `domain`, `types`, `primaryType` y `message`. Los montos llegan como `bigint`.
- **Registro:** `new WdkPolicies().attach(wdk, '<red>').register({ id, name, scope: 'project', rules })`. Después hay que pedir la cuenta con `wdk.getAccount(...)`: una cuenta obtenida antes del registro no queda gobernada.
- **Lo que no coincide con ninguna regla se deniega por defecto** (según el README de `wdk-policies`). Una regla `ALLOW` demasiado estrecha bloquea también lo que no previó.
- El contador de firmas de la prueba envuelve `signTypedData` **debajo** de la capa de policies, así que solo cuenta firmas que la policy dejó pasar.

### La versión que no sirve

`@tetherto/wdk-wallet-evm@2.0.0-rc.1` (tag `rc`) **no se puede usar** [ejecutado en SP1; confirmado hoy]:

- Depende de `github:claudiovb/wdk-wallet#poc-signer`. Esa rama devuelve 404 en GitHub, así que no se puede instalar.
- Según SP1, su cuenta no tiene `signTypedData`, y sin eso x402 no puede firmar.

La beta alternativa es **`1.0.0-beta.29`**, la fijada arriba. Fijar siempre la versión exacta y no usar el tag `rc`.

### Avisos y límites

- **Node:** con Node `22.13.0` npm avisa (`EBADENGINE`) que `bare-module-lexer` pide Node `^22.21.0 || >=24.9.0`. Con `22.23.5` no hay aviso. A1 pasa con `22.13.0`, `22.23.5` y `24.22.3` [ejecutado en C2]. B1 usó Node `24.22.1` (ver abajo).
- **Vulnerabilidades:** `npm audit` marca 3 de severidad alta en una cadena: `ws` (denegación de servicio por memoria) ← `ethers` ← `wdk-wallet-evm`. Con policies `beta.3` el resultado es el mismo [ejecutado en C2]. La corrección es un cambio mayor de versión de Tether. **No se tocó.** Queda para comentar con Tether.
- **No probado en A1** [sin verificar]:
  - el método `authorizePayment` y el registro de un tipo x402 en Core (Etapa 2, requiere los forks);
  - una policy que rechace por URL u origen (policies de Core sin cambios no ven la URL);
  - una condición que **rechace** un mensaje que no coincide (se probó "permitir todo lo esperado" y "denegar todo", no el término medio);
  - `getTokenBalance` con saldo real (no hay red en esta prueba);
  - el SDK `@x402/*`: lo cubre la sección de B1, más abajo;
  - Bare (SP11 lo cubrió en el entorno de spikes, no con este árbol de A1, ni con `wdk-policies@1.0.0-beta.3`).

## SDK de x402 (B1)

### Versiones fijadas

| Paquete | Versión | Uso |
|---|---|---|
| `@x402/core` | `2.33.0` | Dependencia de runtime. Formato de los headers, validación del 402 y tipos. |
| `@x402/evm` | `2.33.0` | Solo desarrollo. Los tests comprueban que `TransferWithAuthorization` coincide con `authorizationTypes` del SDK. |
| `viem` | `2.58.10` | Solo desarrollo. Los tests firman con una cuenta real y recuperan el firmante. |

Probado con Node `24.22.1` y npm `11.19.1`. Todas las versiones están sin `^` ni `~`.

### Resultado: el SDK sirve para x402 v2, `exact`, EIP-3009, pero no para armar la autorización

El `ExactEvmScheme` del SDK crea la autorización solo y no deja fijar sus valores:

- Genera un `nonce` aleatorio.
- Calcula `validBefore` con `Date.now() + maxTimeoutSeconds` y deja `validAfter` en `0`.

Nuestro diseño necesita lo contrario: `nonce` y vigencia se calculan **antes** de firmar, se guardan en la reserva y el autorizador (A3) compara el mensaje firmado con el intent. Con el esquema del SDK, ese mensaje nunca coincidiría.

**Decisión:** el codec usa el SDK para el formato de red y arma la autorización él mismo a partir del intent.

| Parte | Quién la hace |
|---|---|
| Leer el 402 (header `PAYMENT-REQUIRED`, base64) y validarlo | SDK (`@x402/core`) |
| Codificar el header `PAYMENT-SIGNATURE` | SDK (`@x402/core`) |
| Leer el recibo (header `PAYMENT-RESPONSE`) | SDK (`@x402/core`) |
| Armar el mensaje EIP-3009 con nonce y vigencia del intent | Codec (`src/client/x402-codec.js`) |
| Firmar | Nadie en el codec: llama al callback `sign` |

Solo `src/client/x402-codec.js` importa `@x402/*`. Cambiar de SDK toca solo ese archivo.

### Comportamiento definido

- `readOffer` falla (lanza `Error`) si la respuesta no es 402, si falta el header, si el contenido es inválido, si la versión no es 2 o si un monto no es un entero. Falla cerrado.
- `buildPayment` lanza `PaymentError` con `INTENT_MISMATCH` si el intent difiere de la opción en versión, esquema, red, activo, destinatario o monto. En ese caso `sign` nunca se llama. Con `UNSUPPORTED_ASSET` si la oferta no trae el dominio EIP-712 (`extra.name` y `extra.version`), y con `UNSUPPORTED_SCHEME` si la red no es EVM.
- Las direcciones se comparan sin distinguir mayúsculas.
- El mensaje que recibe `sign` lleva `value`, `validAfter` y `validBefore` como `bigint`. El JSON del header los lleva como texto.
- `readReceipt` devuelve `null` si el recibo falta, no se puede leer o no dice quién pagó. El cliente (B4) lo trata como incierto: queda `pending`.

### Verificado después

- **402 real de un vendedor.** En B1 los tests usaban un 402 armado con el codificador del propio SDK. Después se probó contra la API vendedora y el facilitador público en Base Sepolia (ver [verification.md](verification.md) y la [página de evidencia de la demo](https://github.com/SpaceUY/wdk-x402-demo/blob/main/docs/evidence.md)).
- **Direcciones sin checksum.** El SDK las pasa por `getAddress` de viem; el codec las envía tal como vienen del intent. El facilitador aceptó esos pagos en Base Sepolia.

### Sin verificar todavía

- **Bare.** `@x402/core` depende de `zod`. No se probó en Bare.

## Safe as the paying account (S1)

Date: 2026-12-15.
Question: can a WDK Safe account (`@tetherto/wdk-wallet-evm-erc-4337`) pay x402 `exact` + EIP-3009 from its own address, and does a policy block it before the owner's signer runs?
Marks: **[run]** = the code was run and the result observed. **[not verified]** = still to be tested.

### Pinned versions

`@tetherto/wdk-wallet-evm-erc-4337` `1.0.0-beta.30` is added in `compat/`. Its dependencies are the ones already pinned: `@tetherto/wdk-wallet` `1.0.0-beta.28` (one copy in the tree), `@tetherto/wdk-wallet-evm` `1.0.0-beta.29` and `ethers` `6.17.0`.

`1.0.0-beta.26` does not work here: it depends on `@tetherto/wdk-wallet` `1.0.0-beta.25` and `@tetherto/wdk-wallet-evm` `1.0.0-beta.26`, so there would be two copies of `wdk-wallet` next to the forks. It also lacks the `safeAddress` option, which lets the account use a Safe that is already deployed.

### How the Safe account signs

- `getAddress()` returns the Safe's address, not the owner's. That is the `from` of the authorization.
- `signTypedData()` has the owner sign a `SafeMessage(bytes message)` over the EIP-712 hash, in the Safe's own domain (`chainId`, `verifyingContract`). This is what the Safe's `isValidSignature` (ERC-1271) checks.
- With the Safe deployed, the signature is the owner's: 65 bytes. Undeployed, it is wrapped in ERC-6492.
- Signing reads the network (whether the Safe is deployed and, with `safeAddress`, whether the signer is an owner). It does not use the bundler.

### Results with a throwaway seed [run]

Script: `compat/safe-sign.mjs`. It reads Base Sepolia through a public RPC and sends no transactions.

```bash
cd compat
npm ci --ignore-scripts
node safe-sign.mjs   # prints a report and "S1 OK"
```

| Criterion | Result |
|---|---|
| The Safe account has `getAddress`, `getTokenBalance` and `signTypedData` (`X402Account`) | All three exist |
| The payer is the Safe, not the owner | Yes |
| With an allowing policy, the owner signs once | 1 signature on `SeedSignerEvm`; the inner signature recovers to the owner over the `SafeMessage` |
| Undeployed Safe | ERC-6492 signature of 960 bytes (out of scope) |
| With a denying policy | **0 signatures** on the owner's signer; `PolicyViolationError` with `ruleName: deny-all-signatures` |

### Facilitator and USDC side [run, read-only]

- `@x402/evm` 2.33.0 checks the signature with the payer's `isValidSignature` when its address has code, and with `ecrecover` when it does not. With a 65-byte signature it settles through the `transferWithAuthorization(..., uint8 v, bytes32 r, bytes32 s)` overload.
- The Base Sepolia USDC (`0x036C…CF7e`, implementation `0xd74c…c5b5`, `version()` = `2`) has both overloads, `v,r,s` and `bytes`. This version checks the signature through ERC-1271 when `from` is a contract.

### Results with a deployed Safe [run, read-only]

1-of-1 test Safe on Base Sepolia, deployed with `compat/deploy-safe.mjs`. That script sends, from the owner, the factory call WDK puts in its ERC-6492 signatures, so the Safe lands at the address the WDK account predicts. Result: Safe 1.4.1, threshold 1, fallback handler `0x75cf…c226` (the 4337 module v0.3.0). Run with `SAFE_ADDRESS` set, which also exercises the owner check of `safeAddress`.

```bash
cd compat
node --env-file=<file with SAFE_OWNER_SEED_PHRASE and SAFE_ADDRESS> safe-sign.mjs   # "S1 OK"
```

| Criterion | Result |
|---|---|
| Signature of the deployed Safe | 65 bytes, no ERC-6492 wrapper; 1 signature on the owner's signer |
| `isValidSignature(EIP-712 hash, signature)` on the Safe | `0x1626ba7e` (valid through ERC-1271) |
| `transferWithAuthorization` with the `v,r,s` overload from the Safe, simulated with `eth_call` | OK |
| Denying policy | 0 signatures on the owner's signer |

### Hosted facilitator [run, real payments]

Its version is not published, so it was checked with real payments: on 2026-12-15 the hosted facilitator (`https://x402.org/facilitator`) settled four payments of 0.02 USDC from this Safe, two standalone (S2) and two on WDK Core with policies (S3). Each one is a USDC `Transfer` from the Safe, sent with the `v,r,s` overload. The hashes are on the [`wdk-x402-demo` evidence page](https://github.com/SpaceUY/wdk-x402-demo/blob/main/docs/evidence.md). The supported accounts are summarized in the README, under "Supported accounts".
