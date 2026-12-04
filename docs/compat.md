# Compatibilidad de WDK para x402 (tarea A1)

Fecha: 2026-12-04. Autor: Dev 1.
Pregunta: con las versiones **publicadas en npm y sin modificar**, ¿una cuenta WDK firma una autorización EIP-3009 y una policy puede bloquear esa firma?
Respuesta: **sí**. Marcas: **[ejecutado]** = se corrió código y se vio el resultado. **[sin verificar]** = no se probó en A1.

## Versiones fijadas

Instaladas con `npm install --save-exact --ignore-scripts` en `compat/`. El `package-lock.json` fija el árbol completo.

| Paquete | Versión |
|---|---|
| `@tetherto/wdk` (Core) | `1.0.0-beta.24` |
| `@tetherto/wdk-wallet-evm` | `1.0.0-beta.29` |
| `@tetherto/wdk-policies` | `1.0.0-beta.2` |
| `@tetherto/wdk-wallet` (dependencia) | `1.0.0-beta.28`, una sola copia en el árbol |
| `viem` (solo para verificar la firma) | `2.58.10` |
| Node usado | `v22.13.0` |

Son las mismas versiones que usaron los spikes SP1 a SP12, y las últimas publicadas con el tag `latest` al 2026-12-04.

## Resultados [ejecutado]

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

## Qué tiene que saber B1 (Dev 2)

- **`signTypedData` existe** en `wdk-wallet-evm@1.0.0-beta.29`. Se llama con `{ domain, types, message }` y devuelve la firma como texto hexadecimal.
- **La policy ve el mensaje completo.** Una condición recibe `args[0]` con `domain`, `types`, `primaryType` y `message`. Los montos llegan como `bigint`.
- **Registro:** `new WdkPolicies().attach(wdk, '<red>').register({ id, name, scope: 'project', rules })`. Después hay que pedir la cuenta con `wdk.getAccount(...)`: una cuenta obtenida antes del registro no queda gobernada.
- **Lo que no coincide con ninguna regla se deniega por defecto** (según el README de `wdk-policies`). Una regla `ALLOW` demasiado estrecha bloquea también lo que no previó.
- El contador de firmas de la prueba envuelve `signTypedData` **debajo** de la capa de policies, así que solo cuenta firmas que la policy dejó pasar.

## La versión que no sirve

`@tetherto/wdk-wallet-evm@2.0.0-rc.1` (tag `rc`) **no se puede usar** [ejecutado en SP1; confirmado hoy]:

- Depende de `github:claudiovb/wdk-wallet#poc-signer`. Esa rama devuelve 404 en GitHub, así que no se puede instalar.
- Según SP1, su cuenta no tiene `signTypedData`, y sin eso x402 no puede firmar.

La beta alternativa es **`1.0.0-beta.29`**, la fijada arriba. Fijar siempre la versión exacta y no usar el tag `rc`.

## Avisos y límites

- **Node:** npm avisó (`EBADENGINE`) que `bare-module-lexer` pide Node `^22.21`. Usamos `22.13` y todo funcionó. Conviene probar en `22.21` o superior antes de J1.
- **Vulnerabilidades:** `npm audit` marca 3 de severidad alta en una cadena: `ws` (denegación de servicio por memoria) ← `ethers` ← `wdk-wallet-evm`. La corrección es un cambio mayor de versión de Tether. **No se tocó.** Queda para comentar con Tether.
- **No probado en A1** [sin verificar]:
  - el método `authorizePayment` y el registro de un tipo x402 en Core (Etapa 2, requiere los forks);
  - una policy que rechace por URL u origen (policies de Core sin cambios no ven la URL);
  - una condición que **rechace** un mensaje que no coincide (se probó "permitir todo lo esperado" y "denegar todo", no el término medio);
  - `getTokenBalance` con saldo real (no hay red en esta prueba);
  - el SDK `@x402/*` (los spikes usaron `2.33.0`; B1 fija la versión en su spike);
  - Bare (SP11 lo cubrió en el entorno de spikes, no con este árbol de A1).
