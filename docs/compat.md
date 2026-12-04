# Compatibilidad y versiones

Este archivo lo comparten A1 (Dev 1, versiones de WDK) y B1 (Dev 2, SDK de x402). Cada tarea escribe su sección.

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

### Sin verificar todavía

- **402 real de un vendedor.** Los tests usan un 402 armado con el codificador del propio SDK. Falta probarlo contra la API vendedora real (B3) y el facilitador público.
- **Direcciones sin checksum.** El SDK las pasa por `getAddress` de viem; el codec las envía tal como vienen del intent. La firma no depende de las mayúsculas, pero hay que confirmar en Base Sepolia (J1) que el facilitador acepta el payload.
- **Bare.** `@x402/core` depende de `zod`. No se probó en Bare.
