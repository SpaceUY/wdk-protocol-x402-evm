# Reparto de tareas · Etapa 1

> **Plan histórico de la Etapa 1; la fuente de verdad es `src/types.js`.** Este documento describe cómo se repartió el trabajo y no se mantiene al día: los contratos y los resultados actuales (por ejemplo `notePending`, `verifySettlement` o el estado `released`) están en el código y en el [README](../README.md).

Fuente: `WDK_x402_Especificacion_Tecnica_Implementacion.md`. Este documento reparte la **Etapa 1** (módulo comprador + demo) entre **Dev 1** y **Dev 2**. La Etapa 2 (forks de Tether) queda fuera de este reparto.

## 1. Decisiones tomadas

Ya están aceptadas. Si alguna tiene que cambiar más adelante, se cambia `src/types.js` primero y se avisa al otro dev.

| # | Decisión | Definición |
|---|---|---|
| 1 | Alcance | Solo Etapa 1. Etapa 2 después. |
| 2 | Lenguaje | JavaScript ESM + JSDoc, tipos generados con `tsc` (lo pide la spec para el paquete). La demo puede usar TypeScript. |
| 3 | Gestor de paquetes | `npm`, igual que los forks de WDK y que `npm pack` de la spec. Difiere del default `pnpm` de SpaceDev. |
| 4 | Repo de la demo | Repo aparte `wdk-x402-demo` (la spec lo define así). Consume el tarball de `npm pack`. |
| 5 | Formas de los datos | `amount` es `bigint`; `validAfter`/`validBefore` son `number` (segundos Unix); `nonce` es un string `0x` de 32 bytes. |
| 6 | Cuenta WDK | Tipo mínimo `X402Account` (`getAddress`, `getTokenBalance`, `signTypedData`). A1 confirma que la wallet-EVM elegida expone `signTypedData` (la spec avisa que `2.0.0-rc.1` no lo exponía). |
| 7 | Dónde se crea el autorizador | Dentro de `createX402Client`. En Etapa 2 se reemplaza por el protocolo nativo sin cambiar la interfaz HTTP. |

## Glosario rápido

| Término | Qué es |
|---|---|
| **402** | Respuesta HTTP "Payment Required". El proveedor dice cuánto cuesta y de qué formas acepta el pago. |
| **Oferta / opción** | Cada forma de pago que lista el 402 (red, token, monto, destinatario). |
| **Intent** | Objeto plano con todo lo que se quiere pagar (quién, a quién, cuánto, en qué red, hasta cuándo). Es lo que se valida y lo que ven las policies. |
| **EIP-3009** | Firma que autoriza a otro a mover tokens de tu cuenta hasta un monto y una fecha, sin que vos pagues gas. Es lo que firma la wallet. |
| **EIP-712 / typed data** | El formato del mensaje que se firma. Se compara campo por campo con el intent antes de firmar. |
| **Nonce** | Identificador único de una autorización. Evita que se use dos veces. |
| **Reserva** | Apartar el importe en el almacén **antes** de firmar, para que dos compras simultáneas no gasten el mismo dinero. |
| **Idempotente** | Repetir la operación no cambia el resultado. Ej: repetir el mismo `paymentId` no cobra dos veces. |
| **Facilitador** | Servicio que verifica el pago y envía la transacción a la blockchain (y paga el gas). Lo usa el proveedor. |
| **Reconciliar** | Averiguar con evidencia de la cadena qué pasó con un pago dudoso. |
| **Huella** | Hash estable de método + URL normalizada. Detecta si el mismo `paymentId` se reusa para otro recurso. |

## 2. Cómo trabajamos en paralelo

Los contratos ya están en el repo como **placeholders** (`throw new Error('Not implemented')` + `// TODO(<tarea>)`). Cada dev implementa lo suyo contra esos contratos y **emula** lo del otro.

**Regla:** el consumidor escribe el fake en `tests/fakes/`. El dueño reemplaza el placeholder por la versión real sin cambiar la firma. Si hay que cambiar una firma, se habla antes.

| Contrato | Archivo | Dueño | Lo consume | Cómo emularlo mientras no está |
|---|---|---|---|---|
| Tipos compartidos y errores | `src/types.js`, `src/errors.js` | Ambos | Todos | Ya están definidos. |
| `SpendStore` en memoria | `src/budget/create-memory-spend-store.js` | Dev 1 (A2) | Cliente (B4), reconciliación (B5), selección (B2) | `tests/fakes/fake-spend-store.js`: un `Map`, sin atomicidad. |
| Autorizador | `src/authorization/create-authorizer.js` | Dev 1 (A3) | Cliente (B4) | `tests/fakes/fake-authorizer.js`: devuelve `{ status: 'signed', signature: '0xfake', entry }`. |
| Codec x402 | `src/client/x402-codec.js` | Dev 2 (B1) | Cliente (B4); Dev 1 solo en A5 | Dev 1 arma `TypedData` a mano en sus tests. |
| Selección de red | `src/networks/select-funded-option.js` | Dev 2 (B2) | Cliente (B4) | Interna de Dev 2. |
| `ChainView` | `src/types.js` (tipo), implementación en B5 | Dev 2 (B5) | Reconciliación | `tests/fakes/fake-chain.js` con respuestas fijas. |
| Cliente público | `src/client/create-x402-client.js` | Dev 2 (B4, B5) | Demo (A5, B6) | No hace falta: lo usa `with-module.ts` al final. |
| API vendedora `GET /report` | `wdk-x402-demo/seller-api/` | Dev 2 (B3) | `manual.ts` (A5) | Contrato en B3. Dev 1 puede levantar un 402 fijo a mano. |
| Cuenta WDK | `X402Account` en `src/types.js` | Cada uno | A3, B2 | `tests/fakes/fake-account.js` con balance configurable y contador de firmas. |

## 3. Dependencias

```mermaid
flowchart LR
    A1["A1 Spike WDK"] --> A2["A2 SpendStore"]
    A2 --> A3["A3 Autorizador"]
    A2 --> A4["A4 SQLite"]
    A3 --> J1
    A4 --> J1
    A4 --> A5["A5 manual.ts"]
    B3 --> A5
    B1["B1 Codec"] --> B4["B4 Cliente"]
    B2["B2 Selección de red"] --> B4
    B3["B3 API vendedora"] -.-> B4
    B4 --> B5["B5 Reconciliación"]
    B4 --> B6["B6 with-module.ts"]
    A5 --> J1["J1 Integración y evidencia"]
    B5 --> J1
    B6 --> J1
```

Línea continua = bloquea. Punteada = ayuda a probar, no bloquea.

| Dependencia | Tipo | Qué pasa si todavía no está |
|---|---|---|
| A2 → B4/B5 | Blanda | Dev 2 sigue con `fake-spend-store`. |
| A3 → B4 | Blanda | Dev 2 sigue con `fake-authorizer`. |
| B3 → A5 | **Dura** | `manual.ts` no se puede correr contra la API. Por eso conviene hacer B3 antes que B4. |
| A4 → A5 | **Dura** | `manual.ts` usa SQLite. Mientras no esté, arrancar con el almacén en memoria. |
| B4, B5, A3, A4 → J1 | **Dura** | La integración final necesita todo real. |

## 4. Orden sugerido

Los dos pueden empezar ya, sin esperarse. Orden recomendado dentro de cada lista:

| Dev | Orden |
|---|---|
| **Dev 1** | A1 → A2 → A3 → A4 → A5 |
| **Dev 2** | B1 → B2 → B3 → B4 → B5 → B6 |
| **Juntos** | J1, cuando las piezas reales estén listas |

Hitos que destraban al otro dev:
- **A2 listo:** `SpendStore` en memoria real. Dev 2 puede reemplazar `fake-spend-store`.
- **A3 listo:** autorizador real. Dev 2 puede reemplazar `fake-authorizer`.
- **B3 listo:** API vendedora. Dev 1 puede correr `manual.ts` (A5).
- **A1 y B1 listos:** versiones fijadas en `docs/compat.md`.

## 5. Template de tarea

Copiar para cualquier tarea nueva o para cargarla en ClickUp.

```md
### <ID> · <Título>

| | |
|---|---|
| Dueño | Dev 1 / Dev 2 |
| Depende de | <IDs> (dura/blanda) |
| Desbloquea | <IDs> |

**Objetivo.** Una o dos frases.

**Descripción.** En palabras simples: qué hace, cómo funciona, por qué importa y dónde encaja con el resto.
**Pasos sugeridos.** Orden de trabajo en 3 a 6 pasos.

**Entra.** Lista corta.
**No entra.** Lista corta.

**Contrato que expone.** Archivo + firma. Si cambia, avisar.
**Contrato que consume y cómo emularlo.** Archivo + fake.

**Criterios de aceptación**
- [ ] Verificable por prueba o comando, sin interpretación.

**Pruebas requeridas.** Qué casos, en qué archivo.
**Entregables.** Archivos que cambian.
**Riesgos / notas.**

**Definition of Done:** ver sección 8.
```

---

## 6. Dev 1 · Dinero y firma

Dueño de: almacén de gasto, autorizador, adaptador SQLite y `manual.ts`.

### A1 · Spike de compatibilidad WDK

| | |
|---|---|
| Dueño | Dev 1 |
| Depende de | Nada, puede empezar ya |
| Desbloquea | A2, A3 |

**Objetivo.** Probar con una cuenta WDK real que se puede firmar una autorización EIP-3009 y que una policy puede denegar la firma. Fijar versiones.

**Descripción.** Antes de construir el grueso del módulo hay que saber que las piezas de WDK se llevan bien entre sí. Es un experimento corto y descartable: se instala una combinación de versiones de WDK Core, wallet-EVM y policies, se crea una cuenta de prueba y se le pide firmar una autorización EIP-3009. Después se configura una policy que lo prohíba y se comprueba que la firma no ocurre y que el motivo del rechazo llega intacto.

Importa porque la spec reporta que una versión (`2.0.0-rc.1`) de wallet-EVM no exponía `signTypedData`. Si eso se descubre a mitad de A3, se pierde trabajo. Además fija las versiones, así los dos devs trabajan sobre lo mismo. El resultado es un documento (`docs/compat.md`), no código del módulo.

**Pasos sugeridos.**
1. Elegir versiones candidatas de Core, wallet-EVM y policies.
2. Escribir un script que cree una cuenta y llame a `signTypedData` con un `TransferWithAuthorization`.
3. Agregar una policy que deniegue esa firma.
4. Contar las firmas producidas en el caso denegado (debe ser 0) y revisar que la causa se conserve.
5. Anotar versiones y hallazgos en `docs/compat.md`. Si `signTypedData` falta, avisar a Dev 2 enseguida.

**Entra.** Versiones fijas de Core, wallet-EVM y policies. Un script mínimo que firma `TransferWithAuthorization`. Un caso denegado por policy. Resultado en `docs/compat.md`.
**No entra.** Código del módulo.

**Contrato que expone.** `docs/compat.md` con versiones, y confirmación de que `X402Account` (`getAddress`, `getTokenBalance`, `signTypedData`) existe en la combinación elegida.
**Contrato que consume.** Ninguno.

**Criterios de aceptación**
- [ ] `docs/compat.md` lista versiones exactas de Core, wallet-EVM, policies.
- [ ] La cuenta firma el flujo permitido: una firma EIP-3009 válida.
- [ ] El caso denegado deja **cero firmas** y conserva la causa de la policy.
- [ ] Si `signTypedData` no está en la versión, queda documentada la beta alternativa y se avisa a Dev 2 enseguida.

**Riesgos.** La spec reporta que `2.0.0-rc.1` de wallet-EVM no exponía `signTypedData`.

### A2 · `SpendStore` y versión en memoria

| | |
|---|---|
| Dueño | Dev 1 |
| Depende de | A1 (blanda) |
| Desbloquea | A3, A4 (dura); B4, B5 (blanda) |

**Objetivo.** Implementar el almacén en memoria y una **suite de conformidad** que cualquier almacén (también SQLite) debe pasar.

**Descripción.** El `SpendStore` es la libreta de contabilidad del módulo. Guarda cada intento de pago (a quién, cuánto, en qué red y en qué estado) y cuánto del presupuesto del día está gastado o reservado. "Reservar" es apartar el importe antes de firmar, para que dos compras simultáneas no gasten el mismo dinero.

Dos propiedades son las que importan. Cada operación es **atómica** (se hace entera o no se hace) e **idempotente** (repetirla no cambia el resultado: confirmar dos veces el mismo pago no suma el gasto dos veces). Los estados son `pending → settled | rejected | released`.

La **suite de conformidad** es un conjunto de tests escrito una sola vez que recibe "un almacén" y lo prueba. Se corre contra la memoria ahora y contra SQLite en A4, y así garantizamos que los dos se comportan igual. Esta versión en memoria también es la que usan los tests de todo el módulo.

**Pasos sugeridos.**
1. Escribir primero la suite con los casos de los criterios de aceptación.
2. Implementar `reservePending` con un `Map` por clave `budgetId + paymentId`, que decida `won`, `existing`, `conflict` o `limit_exceeded`.
3. Implementar `confirm` y `release` con sus transiciones y sus evidencias.
4. Implementar `getReserved` (suma reservas abiertas de cualquier día).
5. Calcular el día UTC al reservar y no tocarlo después.

**Entra.** `createMemorySpendStore`. Suite en `tests/spend-store.conformance.js`, reutilizable por A4. Máquina de estados `pending → settled | rejected | released`.
**No entra.** SQLite (A4). Lógica de reglas de negocio (A3).

**Contrato que expone.** `SpendStore` de `src/types.js`: `get`, `getReserved`, `reservePending`, `confirm`, `release`.
**Contrato que consume.** Solo tipos.

**Criterios de aceptación**
- [ ] `reservePending` devuelve `won`, `existing` (mismo ID y misma huella), `conflict` (mismo ID, otra huella) o `limit_exceeded`.
- [ ] Con 0,02 disponible y dos reservas de 0,02 compitiendo, solo una gana.
- [ ] `confirm` y `release` son idempotentes: repetir devuelve el estado existente.
- [ ] `release` distingue `rejected_before_signing` (→ `rejected`) de `expired_unsettled` (→ `released`).
- [ ] `getReserved` suma reservas abiertas de cualquier día.
- [ ] El día UTC de la entrada no cambia al confirmar.
- [ ] Gasto confirmado + reservas abiertas del día se compara contra `dailyLimit` por activo lógico.

**Pruebas requeridas.** La suite de conformidad, corrida contra la memoria.
**Entregables.** `src/budget/create-memory-spend-store.js`, `tests/spend-store.conformance.js`.

### A3 · Autorizador

| | |
|---|---|
| Dueño | Dev 1 |
| Depende de | A1, A2 |
| Desbloquea | B4 (blanda), J1 |

**Objetivo.** Validar el `PaymentIntent`, reservar presupuesto, comparar el mensaje EIP-712 y firmar **una sola vez**.

**Descripción.** Es el guardia de seguridad del módulo. Recibe "quiero pagar esto" (el intent) junto con el mensaje que habría que firmar (el typed data) y decide si la wallet firma. Va en este orden:
1. Valida la forma y los tipos del intent.
2. Aplica las reglas de la app: origen, destinatario, activo del catálogo, tope por pago, vigencia máxima y esquema.
3. Reserva en el almacén. Si supera el presupuesto o pierde contra otra compra, termina ahí, sin firma.
4. Compara el mensaje EIP-712 campo por campo con el intent.
5. Consume el permiso de firma y llama a `signTypedData` **una sola vez**.
6. Si algo queda ambiguo (por ejemplo el firmante falla a medias), deja el intento `pending` y no libera nada.

Importa porque protege al usuario: una oferta maliciosa o un bug no pueden hacer firmar algo distinto de lo aprobado, y "una sola firma" evita el doble cobro. Se construye separado del cliente para que en la Etapa 2 el protocolo nativo de Core lo reutilice tal cual.

Un detalle de diseño: una denegación conocida (regla incumplida, presupuesto) se **devuelve** como `rejected`; un fallo de infraestructura (la base no responde) se **lanza** conservando su causa. La app los trata distinto.

**Pasos sugeridos.**
1. Escribir `fake-account` (balance configurable y contador de firmas) y los tests de los criterios.
2. Validación de forma y reglas, con sus códigos de error.
3. Reserva usando el almacén (A2 o su fake).
4. Comparación del typed data contra el intent.
5. Firma única, con manejo de policy denegada (libera como `rejected`) y de error ambiguo (queda `pending`).
6. Prueba de concurrencia: dos llamadas con el mismo ID, una sola firma.

**Entra.** `createAuthorizer`. Validación de forma y tipos primitivos. Reglas: origen, destinatario, activo del catálogo, tope por pago, vigencia máxima, esquema. Reserva antes de firmar. Comparación exacta de dominio, `primaryType`, tipos y mensaje con el intent. Permiso de firma de un solo uso, consumido antes de llamar al firmante. Reserva se mantiene ante error ambiguo.
**No entra.** HTTP, codec, selección de red, reconciliación.

**Contrato que expone.** `createAuthorizer(config).authorizePayment(request)` → `signed | existing | rejected`. Una denegación conocida **devuelve** `rejected`; un fallo de infraestructura **lanza** con `cause`.
**Contrato que consume.** `SpendStore` (A2 real o su fake), `X402Account` (`tests/fakes/fake-account.js`).

**Criterios de aceptación**
- [ ] Origen, destino o monto fuera de reglas devuelve el código tipado correcto (`ORIGIN_NOT_ALLOWED`, `RECIPIENT_NOT_ALLOWED`, `AMOUNT_ABOVE_LIMIT`, `UNSUPPORTED_ASSET`, `UNSUPPORTED_SCHEME`, `AUTHORIZATION_TOO_LONG`) con **cero reservas y cero firmas**.
- [ ] Con precio 0,02 y tope diario 0,05: dos pagos con IDs distintos pasan; el tercero devuelve `DAILY_BUDGET_EXCEEDED` antes de firmar.
- [ ] Un typed data que difiere en un solo campo del intent devuelve `INTENT_MISMATCH` sin firmar.
- [ ] Dos llamadas simultáneas con el mismo `paymentId` producen **a lo sumo una firma** y un gasto.
- [ ] Mismo ID con otra huella devuelve `PAYMENT_ID_CONFLICT`.
- [ ] Si la policy deniega `signTypedData`: sin firma, causa preservada (`POLICY_DENIED`) y la reserva se libera como `rejected`.
- [ ] Si el firmante falla de forma ambigua, la reserva queda `pending`.

**Pruebas requeridas.** `tests/authorizer.test.js`, con `fake-account` que cuenta firmas.
**Entregables.** `src/authorization/create-authorizer.js`, tests, `tests/fakes/fake-account.js`.
**Riesgos.** Es la tarea más larga y la que concentra más reglas. Si hay que simplificar, que sea el detalle de la comparación EIP-712, nunca la regla de una sola firma.

### A4 · Adaptador SQLite (repo demo)

| | |
|---|---|
| Dueño | Dev 1 |
| Depende de | A2 (dura) |
| Desbloquea | A5, J1 |

**Objetivo.** Un `SpendStore` persistente que pasa la **misma** suite de conformidad que la memoria y sobrevive a reinicios.

**Descripción.** Es la misma libreta de A2, pero guardada en un archivo SQLite, para que los pagos y las reservas sobrevivan a un reinicio del proceso. Es lo que permite demostrar el caso de recuperación: se corta la respuesta, se reinicia, y el mismo intento se recupera.

SQLite aporta la atomicidad con dos herramientas: una restricción única sobre `(budgetId, paymentId)` y una transacción de escritura que obliga a las compras simultáneas a esperar su turno. Hay tres detalles que importan:
- Los importes grandes no caben en un número normal de JavaScript (pierden precisión por encima de 2^53). Se guardan como texto decimal y se operan como `bigint` dentro de la transacción.
- Dentro de la transacción solo se toca la base. Nada de RPC, HTTP ni firma, porque son lentos y dejarían la base bloqueada.
- Hay que configurar un tiempo de espera para cuando haya contención.

**Pasos sugeridos.**
1. Crear el esquema con la restricción única.
2. Implementar `reservePending` dentro de una transacción de escritura (verifica unicidad, presupuesto y reservas, y persiste).
3. Implementar `confirm`, `release`, `get` y `getReserved`.
4. Correr la suite de conformidad de A2 contra este almacén.
5. Agregar las pruebas propias de SQLite: reinicio, importes grandes y compras que compiten.

**Entra.** `wdk-x402-demo/sqlite-store/`. Restricción única sobre `(budgetId, paymentId)`. Transacción de escritura que serializa el cálculo y la reserva. Importes como texto decimal, `bigint` dentro de la transacción. Espera configurada ante contención.
**No entra.** RPC, HTTP o firma dentro de la transacción.

**Contrato que expone.** Una función `createSqliteSpendStore(path)` que devuelve un `SpendStore`.
**Contrato que consume.** `SpendStore` y la suite de A2.

**Criterios de aceptación**
- [ ] Pasa `tests/spend-store.conformance.js` completa.
- [ ] Dos compras compiten por el último importe: solo una reserva.
- [ ] Cerrar y reabrir la base devuelve el mismo estado (reinicio).
- [ ] Importes grandes (>2^53) se guardan y leen sin pérdida.

**Entregables.** `wdk-x402-demo/sqlite-store/`, su prueba de conformidad.

### A5 · `manual.ts` (integración directa)

| | |
|---|---|
| Dueño | Dev 1 |
| Depende de | A4 (dura), B3 (dura) |
| Desbloquea | J1 |

**Objetivo.** El cliente "sin módulo": mismas reglas, pero escritas paso a paso por la app con WDK + x402 SDK + almacén.

**Descripción.** La demo compara dos formas de integrar. Esta es la de hoy, sin nuestro módulo: un script donde la app hace a mano cada paso del flujo, usando directamente el x402 SDK, la cuenta WDK y el almacén SQLite. Leer el 402, elegir la red con saldo, armar el intent, reservar, firmar, reenviar y registrar el resultado.

Sirve para que Tether vea cuánto código tiene que escribir y mantener el integrador sin el módulo. Por eso aplica las **mismas reglas** que `with-module.ts` (0,02 por consulta, 0,05 por día) y imprime los resultados en el **mismo formato**, para poder abrir los dos archivos lado a lado y correr el mismo caso en ambos.

**Pasos sugeridos.**
1. Esperar o emular `GET /report` (B3) y tener el almacén SQLite (A4).
2. Escribir los pasos del flujo en orden, como funciones chicas y legibles.
3. Aplicar las reglas (origen, destinatario, tope por pago, tope diario) con el almacén.
4. Imprimir el resultado de cada intento en el formato acordado.
5. Correr los tres intentos del caso base: dos pagan y el tercero se bloquea.

**Entra.** `wdk-x402-demo/clients/manual.ts`. Leer 402, elegir red con saldo, construir el intent, reservar, firmar, reenviar y registrar.
**No entra.** Usar `createX402Client`. Ese es `with-module.ts` (B6).

**Contrato que consume.** `GET /report` (B3), `SpendStore` SQLite (A4).

**Criterios de aceptación**
- [ ] Con precio 0,02 y tope 0,05 paga dos veces con IDs distintos y bloquea la tercera antes de firmar.
- [ ] Imprime resultado por intento en el mismo formato que `with-module.ts` (el formato lo define A5 y B6 lo replica).
- [ ] Usa un `budgetId` propio, independiente del de `with-module.ts`.

**Entregables.** `wdk-x402-demo/clients/manual.ts`.

---

## 7. Dev 2 · Flujo y red

Dueño de: codec, selección de red, API vendedora, cliente, reconciliación, eventos y `with-module.ts`.

### B1 · Codec x402 y spike del SDK

| | |
|---|---|
| Dueño | Dev 2 |
| Depende de | Nada, puede empezar ya |
| Desbloquea | B4 |

**Objetivo.** Aislar el SDK oficial de x402 detrás de `X402Codec` y comprobar que sirve para v2, `exact`, EIP-3009.

**Descripción.** x402 es un protocolo y el SDK oficial es quien sabe leer y armar sus mensajes. El codec es un adaptador: el resto del módulo nunca toca el SDK, solo esta interfaz de tres funciones. Si la versión del SDK da problemas (la spec reporta diferencias con el codec alternativo), se cambia solo este archivo.

- `readOffer`: traduce la respuesta 402 a una lista de opciones de pago en nuestro formato, con los montos en `bigint`.
- `buildPayment`: arma la autorización de pago. Cuando necesita una firma, **no firma él**: llama al callback `sign` que le entrega el cliente, que pasa por el autorizador y las policies. Devuelve los headers del reintento.
- `readReceipt`: lee el recibo que devuelve el vendedor después de cobrar. Devuelve `null` si falta.

Se crea **una instancia por intento**, porque el SDK puede guardar estado que no debe compartirse entre pagos simultáneos.

**Pasos sugeridos.**
1. Instalar el SDK y fijar la versión en `docs/compat.md`.
2. Grabar un 402 real (o armarlo a mano) para usar en los tests.
3. Implementar `readOffer` y probarlo con el 402 grabado.
4. Implementar `buildPayment` con el callback `sign`.
5. Implementar `readReceipt`.
6. Probar dos codecs a la vez para confirmar que no comparten estado.

**Entra.** `createX402Codec`: `readOffer`, `buildPayment` (con callback `sign`), `readReceipt`. Una instancia por intento. Controles de token y monto. Versión del SDK en `docs/compat.md`.
**No entra.** HTTP, reglas de negocio, reserva.

**Contrato que expone.** `X402Codec` de `src/client/x402-codec.js`.
**Contrato que consume.** Ninguno.

**Criterios de aceptación**
- [ ] `readOffer` normaliza un 402 v2 real o grabado a `X402Offer` con `amount` en `bigint`.
- [ ] `buildPayment` obtiene la firma **solo** por el callback `sign` y devuelve los headers del reintento.
- [ ] Dos codecs creados a la vez no comparten estado (prueba concurrente).
- [ ] `readReceipt` devuelve `null` si falta el recibo.
- [ ] Si el SDK no cumple, queda documentado y la interfaz permite cambiarlo sin tocar el cliente.

**Pruebas requeridas.** `tests/x402-codec.test.js` con un 402 grabado.
**Riesgos.** La spec reporta diferencias entre el SDK y el codec alternativo.

### B2 · Catálogo de activos y selección de red

| | |
|---|---|
| Dueño | Dev 2 |
| Depende de | Nada, puede empezar ya |
| Desbloquea | B4 |

**Objetivo.** Elegir la red con saldo libre, respetando el orden configurado.

**Descripción.** Un 402 puede aceptar el pago en varias redes. Esta función decide cuál usar. Primero descarta las ofertas que no sirven (esquema, red, token, destinatario, monto o vigencia). Después recorre las redes en el orden que configuró la app y se queda con la primera cuya oferta tenga saldo libre.

"Saldo libre" es el saldo que la cadena dice que tiene la wallet **menos** lo que ya está reservado por pagos en curso. Sin esa resta, dos pagos simultáneos verían el mismo saldo y los dos creerían poder pagar. Si ninguna red alcanza, devuelve `NO_FUNDED_NETWORK` con un motivo claro.

Una aclaración: estos filtros son para **elegir**. La validación que protege la plata es la de A3, que vuelve a verificar todo. Esta tarea incluye además el catálogo inicial de activos (USDC de prueba en Base Sepolia, con sus decimales y dominio EIP-712).

**Pasos sugeridos.**
1. Armar el catálogo inicial y confirmar la dirección del token (con A1/B1).
2. Filtrar ofertas incompatibles.
3. Leer saldo por red y restar `getReserved`.
4. Elegir la primera red con saldo, conservando el orden de ofertas dentro de una misma red.
5. Armar el rechazo `NO_FUNDED_NETWORK` cuando ninguna alcanza.

**Entra.** `selectFundedOption`. Descartar ofertas que no cumplen esquema, red, activo, destinatario, monto o vigencia. Saldo libre = saldo leído − `getReserved`. Catálogo inicial: USDC de prueba en Base Sepolia (dirección verificada en A1/B1).
**No entra.** Las reglas autoritativas (son de A3).

**Contrato que expone.** `selectFundedOption(args)` → `selected | rejected`.
**Contrato que consume.** `SpendStore.getReserved` (fake), `X402Account.getTokenBalance` (`tests/fakes/fake-account.js`).

**Criterios de aceptación**
- [ ] Con dos ofertas compatibles y la primera sin saldo libre por reservas, elige la segunda.
- [ ] Si ninguna tiene fondos, devuelve `NO_FUNDED_NETWORK` y la causa se entiende.
- [ ] Dentro de una misma red conserva el orden de las ofertas.
- [ ] Una oferta con activo fuera del catálogo se descarta (`UNSUPPORTED_ASSET`).

**Entregables.** `src/networks/select-funded-option.js`, test, catálogo inicial.

### B3 · API vendedora `GET /report`

| | |
|---|---|
| Dueño | Dev 2 |
| Depende de | Nada, puede empezar ya |
| Desbloquea | A5 (dura), B4 (blanda) |

**Objetivo.** El proveedor de la demo. Conviene hacerla antes que B4 porque desbloquea A5.

**Descripción.** Es el "vendedor" contra el que se prueba todo. Un servidor chico con un solo endpoint, `GET /report`, que cuesta 0,02 USDC. Sin pago, responde `402` con las opciones. Con una autorización firmada, la verifica con el **facilitador** (el servicio que confirma el pago y envía la transacción a la blockchain, pagando el gas) y responde `200` con el reporte y un recibo.

Tiene dos modos:
- **Facilitador público de x402 en Base Sepolia:** el pago real de testnet, con un hash verificable.
- **Facilitador simulado:** para los casos controlados que son difíciles de provocar en testnet, como perder la respuesta después de cobrar o demorarla.

Conviene tenerla pronto porque `manual.ts` (A5) la necesita para probarse. Nunca sigue redirecciones.

**Pasos sugeridos.**
1. Servidor con `GET /report` que devuelve el 402 con una oferta correcta.
2. Verificación y liquidación con el facilitador público.
3. Facilitador simulado con opciones (perder respuesta, demorar).
4. Variables de entorno de ejemplo y README de arranque.
5. Verificar que el codec de B1 lee el 402 que genera.

**Entra.** `wdk-x402-demo/seller-api/`. Precio 0,02 USDC (`20_000` unidades). Facilitador público de x402 en Base Sepolia, y un facilitador simulado para casos controlados (pérdida de respuesta, demora).
**No entra.** Otros endpoints, POST, esquemas `upfront`/`escrow`.

**Contrato que expone.**
- Sin pago: `402` con `accepts` (esquema `exact`, red `eip155:84532`, activo, `payTo`, `amount`, `maxTimeoutSeconds`).
- Con pago válido: `200` con el reporte y el recibo de pago.
- Sin redirecciones.

**Criterios de aceptación**
- [ ] `GET /report` sin pago devuelve `402` con una oferta que `readOffer` (B1) lee.
- [ ] Con una autorización válida devuelve `200`, el reporte y un `txHash` verificable.
- [ ] El modo simulado permite perder la respuesta tras liquidar.
- [ ] README con variables de entorno de ejemplo (sin secretos en el código).

### B4 · Cliente `createX402Client` y eventos

| | |
|---|---|
| Dueño | Dev 2 |
| Depende de | B1, B2 (duras); A2, A3 (blandas) |
| Desbloquea | B5, B6, J1 |

**Objetivo.** Orquestar el flujo completo: idempotencia, HTTP, selección, autorización, reintento y recibo.

**Descripción.** Es la API pública del paquete y el director de orquesta. La app llama `client.fetch(url, { paymentId })` y el cliente coordina todas las piezas, en el orden de la spec:
1. Mira en el almacén si ese `paymentId` ya existe, **antes** de tocar la red. Si existe devuelve su estado; si la huella del recurso cambió, devuelve conflicto.
2. Hace el GET inicial, sin seguir redirecciones. Si no hay 402, devuelve `free`.
3. Lee la oferta con el codec y elige la red (B2).
4. Construye el intent. El origen sale de la URL real, **no** de la que declara la oferta. Genera nonce y vigencia.
5. Pasa por el autorizador (A3), que reserva y firma.
6. Reenvía el mismo GET con la firma, a la URL ya validada y sin redirecciones.
7. Verifica que el recibo corresponda al intento.
8. Emite los eventos **después** de persistir cada estado.

La regla de oro: ante cualquier duda después de abrir la reserva (timeout, respuesta ambigua, cancelación, recibo que falta), el resultado es `pending`. Nunca se asume que falló. Mientras A2 y A3 no estén, trabaja con sus fakes.

**Pasos sugeridos.**
1. Escribir los fakes que faltan (autorizador, almacén, vendedor) y los tests de los criterios.
2. Camino feliz: 402 → pago → `settled`.
3. Consulta de idempotencia previa y conflicto de huella.
4. Reintento sin redirecciones y verificación del recibo.
5. Resultados `pending` y distinción entre error previo al intento y respuesta incierta.
6. Eventos con `emitPaymentEvent`, sin datos sensibles.

**Entra.** `createX402Client(config)` con `fetch(url, { paymentId, signal })`. Orden: consultar `(budgetId, paymentId)` **antes** de HTTP → pedir → leer 402 → elegir red → construir intent (origen = URL efectiva, nonce y vigencia) → autorizar → reintentar con la firma sin seguir redirecciones → verificar recibo. `emitPaymentEvent`. Resultados `free | settled | pending | rejected`.
**No entra.** Reconciliación (B5), reglas (A3).

**Contrato que expone.** `X402Client.fetch` y `PaymentResult` de `src/types.js`.
**Contrato que consume.** `Authorizer` (A3 o `fake-authorizer`), `SpendStore` (A2 o fake), `X402Codec` (B1), `selectFundedOption` (B2).

**Criterios de aceptación**
- [ ] Una solicitud sin pago exigido devuelve `free` con el estado HTTP del proveedor.
- [ ] Una solicitud con 402 válida devuelve `settled` con reporte, recibo y `txHash`.
- [ ] Repetir el mismo `paymentId` devuelve el estado sin una segunda firma ni gasto.
- [ ] Mismo `paymentId` con otro recurso devuelve `PAYMENT_ID_CONFLICT`.
- [ ] Una redirección en el GET autorizado **no** reenvía la autorización.
- [ ] Respuesta ambigua, timeout, cancelación tras iniciar el envío o recibo que no coincide devuelven `pending`.
- [ ] Un error de transporte antes de crear el intento se distingue de una respuesta incierta después de abrir la reserva.
- [ ] Eventos `rejected`, `signed`, `pending`, `settled` se emiten **después** de persistir; si el callback falla, el pago conserva su estado.
- [ ] Ningún evento incluye la firma, claves ni query params sensibles.

**Pruebas requeridas.** `tests/client.test.js` con codec, autorizador, almacén y vendedor emulados.
**Entregables.** `src/client/create-x402-client.js`, `src/events/emit-payment-event.js`, tests.

### B5 · Reconciliación

| | |
|---|---|
| Dueño | Dev 2 |
| Depende de | B4 (dura), A2 (blanda) |
| Desbloquea | J1 |

**Objetivo.** `client.payments.reconcile(paymentId)` resuelve un intento pendiente con evidencia de la cadena, también tras reiniciar.

**Descripción.** Qué pasa si se corta la conexión justo después de firmar: no sabemos si el vendedor llegó a cobrar. `reconcile(paymentId)` lo averigua mirando la blockchain. Hay tres desenlaces posibles:
- **Se cobró** → `settled`, y se confirma el gasto en el almacén.
- **La autorización venció y no se cobró** → `released`, y se libera el presupuesto reservado.
- **No hay evidencia suficiente** → sigue `pending`.

Es una tarea de prudencia: un timeout, un error de RPC o la hora local **no alcanzan** para liberar. Un nonce consumido sin una transferencia que coincida (pagador, destinatario y monto) tampoco alcanza para confirmar. Se busca por `txHash` si existe y, si no, por red + contrato + pagador + nonce. Funciona tras reiniciar porque lee todo del almacén.

`ChainView` es el envoltorio de lectura de la cadena (RPC). Tenerlo como interfaz permite probar con un fake sin red.

**Pasos sugeridos.**
1. Escribir `fake-chain` y los tests de las tres ramas.
2. Implementar la búsqueda por `txHash` y por nonce.
3. Implementar la confirmación con evidencia de transferencia coincidente.
4. Implementar la liberación con vigencia vencida (a nivel de confirmación) y sin liquidación.
5. Implementar la implementación real de `ChainView` sobre RPC.
6. Probar que repetir la reconciliación no duplica nada.

**Entra.** `reconcilePayment` y una implementación de `ChainView` sobre RPC. Búsqueda por `txHash` o, sin él, por red + contrato + pagador + nonce. Confirmar solo con transferencia coincidente (pagador, destinatario, monto). Liberar solo con vigencia vencida (a nivel de confirmación configurado) y sin liquidación.
**No entra.** Proceso automático al arrancar ni cola de auditoría.

**Contrato que expone.** `reconcilePayment(args)` y `X402Client.payments.reconcile`.
**Contrato que consume.** `SpendStore.confirm/release`, `ChainView` (`tests/fakes/fake-chain.js`).

**Criterios de aceptación**
- [ ] Evidencia coincidente → `settled` y confirma el gasto.
- [ ] Autorización vencida y sin liquidar → `released` con evidencia `expired_unsettled`.
- [ ] Timeout, error de RPC o la hora local **solos** dejan `pending`.
- [ ] Un nonce consumido de causa desconocida **no** confirma.
- [ ] Repetir la reconciliación no duplica registro ni firma.
- [ ] Funciona tras reiniciar el proceso (estado leído del almacén).
- [ ] Emite `settled` / `released` después de persistir.

**Entregables.** `src/reconcile/reconcile-payment.js`, implementación de `ChainView`, tests.

### B6 · `with-module.ts` y empaquetado

| | |
|---|---|
| Dueño | Dev 2 |
| Depende de | B4, A4 (duras) |
| Desbloquea | J1 |

**Objetivo.** El cliente "con módulo", lado a lado con `manual.ts`.

**Descripción.** Hace lo mismo que `manual.ts`, pero en pocas líneas: crea el cliente con una configuración declarativa (redes, reglas, presupuesto, almacén SQLite, eventos) y llama a `client.fetch`. Su valor es la comparación: se abren los dos archivos lado a lado y se ve cuánto código se ahorra el integrador.

Además prueba algo importante: que el paquete se instala como lo haría un tercero. Se genera el tarball con `npm pack`, se instala en `wdk-x402-demo` y se corre **sin** acceder al código fuente del módulo. Si faltan cosas en `exports` o en los tipos generados, se descubre acá.

**Pasos sugeridos.**
1. Generar el tarball con `npm pack` e instalarlo en el repo demo.
2. Escribir la configuración declarativa con el almacén SQLite (A4).
3. Correr los tres intentos del caso base.
4. Imprimir el resultado en el mismo formato que `manual.ts`.

**Entra.** `wdk-x402-demo/clients/with-module.ts` con `createX402Client` y la configuración declarativa. Instalar el módulo desde el tarball de `npm pack`.
**No entra.** Reimplementar pasos del flujo.

**Criterios de aceptación**
- [ ] Se instala el tarball en `wdk-x402-demo` y corre sin acceder al código fuente del módulo.
- [ ] Con 0,02 y tope 0,05: dos pagos y el tercero bloqueado antes de firmar.
- [ ] Imprime el resultado en el mismo formato que `manual.ts`.
- [ ] Usa un `budgetId` propio, independiente del de `manual.ts`.

---

## 8. Tarea conjunta

### J1 · Integración y evidencia

**Descripción.** Se juntan las piezas reales (sin fakes) y se corre la matriz de casos de la spec sobre los dos clientes. Cada dev **valida lo del otro**, no lo propio: quien escribió el código es quien peor ve sus propios supuestos. El resultado es la evidencia que se entrega: qué casos se liquidaron en Base Sepolia y cuáles se reprodujeron en un entorno controlado, con el README que lo explica.

Los casos controlados (red secundaria, llamadas simultáneas, respuesta perdida) viven en `wdk-x402-demo/controlled-cases/` y se corren con el facilitador simulado de B3.

**Criterios de aceptación** (spec, sección 5, Etapa 1)
- [ ] **Demo en Base Sepolia:** ambos clientes ejecutan el mismo `GET /report`, reciben el reporte y la transferencia se verifica por hash. Cada uno paga dos veces y bloquea la tercera antes de firmar.
- [ ] **Selección de red:** prueba controlada con dos ofertas (primera sin saldo, segunda financiada; ambas agotadas devuelve error sin firma).
- [ ] **Oferta y firma inválidas:** origen, destinatario, token, tope, vigencia, esquema y mensaje distinto rechazan **antes de firmar**; una redirección no reenvía la autorización.
- [ ] **Concurrencia e IDs:** dos compras compiten por el último importe en SQLite (una reserva); dos llamadas con el mismo ID dan a lo sumo una firma; otro recurso con el mismo ID da conflicto.
- [ ] **Recuperación:** pérdida de respuesta + reinicio; ramas confirmar, liberar al vencer y seguir pendiente sin evidencia; repetir no duplica.
- [ ] **Consumo del paquete:** tarball de `npm pack` instalado en el repo demo, README y variables de ejemplo.
- [ ] El README distingue qué resultados salieron de testnet y cuáles de un entorno controlado.

---

## 9. Definition of Done (todas las tareas)

- [ ] `npm run lint`, `npm test` y `npm run build:types` pasan.
- [ ] Cumple todos los criterios de aceptación de la tarea, cada uno con una prueba o un comando.
- [ ] La firma del contrato no cambió; si cambió, se avisó y se actualizó `src/types.js`.
- [ ] Sin secretos ni claves en el código; configuración por variables de entorno.
- [ ] Sin logs de claves, firmas ni datos sensibles.
- [ ] El placeholder (`// TODO(<ID>)`) se eliminó donde corresponde.
- [ ] Revisado por el otro dev.
- [ ] Commits convencionales (`feat:`, `test:`, `chore:`), en rama `feature/<ID>-...`.

## 10. Fuera de este reparto (Etapa 2)

Clase `X402Protocol` en `wdk-wallet`, registro por cuenta en Core, wrapper de `wdk-policies` y regresión nativa en Node y Bare. Se planifica una vez que la Etapa 1 sea reproducible.
