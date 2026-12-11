# Reparto de tareas · Etapa 2

Fuente: `WDK_x402_Especificacion_Tecnica_Implementacion.md`, secciones 3, 4 y 5. Este documento reparte la **Etapa 2** (integración nativa en los forks de WDK) entre **Dev 1** y **Dev 2**. La Etapa 1 está en `docs/task-split.md` y sus tareas ya están hechas.

## 1. Decisiones tomadas

Ya están aceptadas. Si alguna tiene que cambiar, se cambia primero el contrato (`wdk-wallet/src/protocols/x402-protocol.js`, `src/types.js`, `src/errors.js`) y se avisa al otro dev.

| # | Decisión | Definición |
|---|---|---|
| 1 | Reparto | Por capa. Dev 1 = forks de Tether (`wdk-wallet`, `wdk`, `wdk-policies`). Dev 2 = módulo nativo y demo. |
| 2 | Nombres | Clase base `X402Protocol`, método `authorizePayment(request)`, getter `getX402Protocol(label)`. Se revisan con Tether al final (spec, sección 7). |
| 3 | Firma de `authorizePayment` | La misma que el `Authorizer` de la Etapa 1: recibe `{ intent, fingerprint, typedData, observedBalance }` y devuelve `signed \| existing \| rejected`. Una denegación conocida se **devuelve**; un fallo de infraestructura se **lanza**. No hay "permiso de firma" aparte: el cliente ya arma el `typedData` antes de autorizar. |
| 4 | Registro | Por cuenta (`account.registerProtocol('x402', X402ProtocolEvm, config)`), como pide la spec. El registro global (`wdk.registerProtocol`) también funciona, pero Core construye el protocolo x402 **siempre sobre la cuenta gobernada** (ver C1). Hoy Core construye los protocolos globales sobre la cuenta sin gobernar, y eso saltearía la policy de `signTypedData`. |
| 5 | Dos evaluaciones de policy | (1) `authorizePayment`: la policy ve `args[0].intent` (origen, monto, destinatario) antes de reservar. (2) `signTypedData`: la policy ve el mensaje EIP-712 antes de firmar. Con cualquier policy sobre la cuenta, ambas necesitan una regla `ALLOW` explícita (`wdk-policies` deniega por defecto). |
| 6 | Superficie del protocolo | `authorizePayment` es el **único** método público de `X402ProtocolEvm`. `wdk-policies` gobierna cualquier otro método público y lo deniega por defecto. El protocolo no lee miembros `_` de la cuenta: la cuenta gobernada los oculta. |
| 7 | Argumentos | `wdk-policies` copia cada argumento con `structuredClone`. El request solo lleva datos planos y `bigint`: nada de `Response`, `URL`, `Headers`, funciones ni `AbortSignal`. |
| 8 | Errores | Se agrega `PROTOCOL_UNAVAILABLE` a `src/errors.js` (ya hecho). Protocolo no registrado → `rejected` con ese código. Una policy que deniega `authorizePayment` → `rejected` con `POLICY_DENIED` y la causa original en `cause`. |
| 9 | Versiones | `@tetherto/wdk` `1.0.0-beta.24` y `@tetherto/wdk-wallet` `1.0.0-beta.28` (forks), `@tetherto/wdk-policies` `1.0.0-beta.3` (fork), `@tetherto/wdk-wallet-evm` `1.0.0-beta.29` (de npm, sin fork). `docs/compat.md` validó `policies` en `beta.2`: C2 repite la prueba con `beta.3`. |
| 10 | Forks | Bajo `ValentinaVelazquezSpace`, con `upstream` apuntando a Tether. Cada tarea va en su rama `feature/<ID>-<slug>` y su PR hacia `main` del fork. El PR a Tether se abre al final, acordado con ellos. |
| 11 | Alcance | Fuera: POST, `upfront`, `escrow`, dispositivos móviles, USD₮0, plantilla `create-wdk-module`, reconciliación automática al arrancar y cola durable de auditoría. |
| 12 | Gestor de paquetes | El módulo y la demo usan `pnpm` (decisión 3 de `task-split.md`). Los forks (C1, C2 y sus verificaciones) siguen con `npm`, igual que sus repos upstream: los comandos de esas tareas no cambian. |

## 2. Cómo trabajamos en paralelo

**Regla de la Etapa 1:** el consumidor escribe el fake en `tests/fakes/`; el dueño del contrato lo reemplaza por el real sin cambiar la firma.

| Contrato | Archivo | Dueño | Lo consume | Cómo emularlo mientras no está |
|---|---|---|---|---|
| Clase base `X402Protocol` | `wdk-wallet/src/protocols/x402-protocol.js` (ya escrita, commit `feat: add the X402Protocol base class contract`) | Dev 1 (C1) | D1 | `tests/fakes/fake-x402-protocol-base.js` en el módulo: la misma clase con constructor `(account, config)` y `authorizePayment` que lanza. |
| `getX402Protocol(label)` en Core | `wdk/src/wdk.js` | Dev 1 (C1) | D1, D2, D3 | Un objeto cuenta de prueba con `getX402Protocol` que devuelve el protocolo. |
| Gobierno por policies | `wdk-policies/src/policy-account-proxy.js` | Dev 1 (C2) | D3 | Una cuenta de prueba cuyos métodos lanzan un error con `name: 'PolicyViolationError'`. |
| Autorizador | `src/authorization/create-authorizer.js` | Dev 1 (A3, hecho) | D1 | Ya está. |
| Código `PROTOCOL_UNAVAILABLE` | `src/errors.js` | Ambos | D1 | Ya está. |

## 3. Dependencias

```mermaid
flowchart LR
    C1["C1 Clase base y registro en Core"] --> C2["C2 Policies"]
    C1 --> C3["C3 Empaquetado y compatibilidad"]
    C2 --> C3
    C1 -.-> D1["D1 Protocolo nativo del módulo"]
    D1 --> D2["D2 Demo nativa"]
    C1 --> D2
    D2 --> D3["D3 Casos de policy nativos"]
    C2 --> D3
    D2 -.-> C3
    C3 --> J2["J2 Integración y evidencia"]
    D3 --> J2
```

Línea continua = bloquea. Punteada = ayuda a probar, no bloquea.

| Dependencia | Tipo | Qué pasa si todavía no está |
|---|---|---|
| C1 → D1 | Blanda | Dev 2 sigue con `fake-x402-protocol-base`. |
| C1 → D2 | **Dura** | La demo necesita Core con `getX402Protocol`. |
| C1 → C2 | **Dura** | `wdk-policies` prueba contra la clase base y el getter reales. |
| C2 → D3 | **Dura** | Los casos de policy necesitan el gobierno real. |
| D2 → C3 | Blanda | C3 puede armar su propio script de instalación y reemplazarlo por el de D2. |
| C3, D3 → J2 | **Dura** | La integración final necesita todo real, instalado desde tarballs. |

Orden sugerido: **Dev 1:** C1 → C2 → C3. **Dev 2:** D1 → D2 → D3. **Juntos:** J2.

Hitos que destraban al otro dev:
- **C1 listo:** clase base y Core reales. Dev 2 reemplaza el fake y arranca D2.
- **C2 listo:** Dev 2 corre D3.
- **D2 listo:** Dev 1 reemplaza su script de instalación por el de la demo.

---

## 4. Dev 1 · Forks de WDK

Dueño de: `wdk-wallet`, `wdk` y `wdk-policies`.

### C1 · Clase base `X402Protocol` y registro nativo en Core

| | |
|---|---|
| Dueño | Dev 1 |
| Repos | `wdk-wallet`, `wdk` |
| Rama | `feature/C1-x402-base-class` (en cada repo) |
| Depende de | Nada. La clase base ya está escrita en `wdk-wallet` |
| Desbloquea | C2, C3 (duras); D1 (blanda), D2 (dura) |

**Objetivo.** Que `account.getX402Protocol(label)` devuelva un protocolo x402 registrado, construido siempre sobre la cuenta que Core entrega (la gobernada, si hay policies).

**Descripción.** Core reconoce los tipos de protocolo (swap, bridge, lending…) por su clase base, con `instanceof`. Para x402 hay que sumar una categoría más: la clase base `X402Protocol` (en `wdk-wallet`, ya escrita con la firma acordada) y su registro en Core, con el getter `getX402Protocol(label)` en cada cuenta.

Hay un detalle de seguridad. Cuando Core construye un protocolo registrado globalmente (`wdk.registerProtocol`), lo hace sobre la cuenta **sin gobernar**, aunque haya policies. Con las categorías existentes eso es una decisión de Tether. Para x402 saltearía la segunda evaluación de policy (`signTypedData`). Por eso, para la categoría `x402`, `_buildProtocol` usa siempre el argumento `subject` (la cuenta gobernada) y no la cuenta cruda. El resto de las categorías no cambia.

**Pasos sugeridos.**
1. En `wdk-wallet`: escribir `tests/x402-protocol.test.js` y comprobar que `X402Protocol` y `IX402Protocol` salen de `@tetherto/wdk-wallet/protocols`.
2. En `wdk`: en `src/wdk.js`, importar `X402Protocol`, agregar `x402: Object.create(null)` a `_protocols`, una rama en `registerProtocol`, una línea en `categoryOf` y `registered.x402`.
3. Agregar `account.getX402Protocol = (label) => account._buildProtocol('x402', label)` y hacer que `_buildProtocol` construya con `subject` cuando la categoría es `x402`, también para el registro global.
4. En `src/wallet-account-with-protocols.js`: sumar los typedefs `IX402Protocol` y `X402Protocol` a la unión `Protocol`, y el método `getX402Protocol(label)` en `IWalletAccountWithProtocols` (lanza `NotImplementedError`, como los demás).
5. Tests en `wdk/tests/wdk.test.js`, copiando el estilo de `getSdaProtocol`.
6. Instalar `wdk-wallet` en `wdk` **sin tocar `package.json`**: `npm pack` del fork y `npm install --no-save <tarball>`.
7. Regenerar tipos con `npm run build:types` y commitear **solo** los `.d.ts` de los archivos tocados: los `types/` de upstream están desactualizados y `tsc` reescribe todos.

**Entra.** Tests de la clase base. Categoría `x402` en Core: registro global y por cuenta, `getX402Protocol`, construcción sobre `subject`. Tipos.
**No entra.** Policies (C2). El protocolo EVM (D1). Cambiar cómo se construyen las otras categorías.

**Contrato que expone.** `X402Protocol` / `IX402Protocol` en `@tetherto/wdk-wallet/protocols` y `account.getX402Protocol(label)`. Si cambian, avisar a Dev 2.
**Contrato que consume.** Ninguno.

**Criterios de aceptación**
- [ ] `new X402Protocol(account, config)` guarda la cuenta y la config (por defecto `{}`). `authorizePayment` sin implementar lanza `NotImplementedError`. Una subclase que lo implementa funciona (`tests/x402-protocol.test.js`).
- [ ] `X402Protocol` e `IX402Protocol` se importan desde `@tetherto/wdk-wallet/protocols` y están en `types/`.
- [ ] `account.registerProtocol('x', Sub, config)` y `account.getX402Protocol('x')` devuelven una instancia construida con `(account, config)`.
- [ ] `wdk.registerProtocol('ethereum', 'x', Sub, config)` y `getX402Protocol('x')` en una cuenta de esa blockchain devuelven una instancia.
- [ ] `account._buildProtocol('x402', 'x', otraCuenta)` construye con `otraCuenta`, tanto con registro global como por cuenta.
- [ ] Un label sin registrar lanza `No x402 protocol registered for label: <label>.`
- [ ] Un protocolo registrado como swap **no** aparece en `getX402Protocol` (y al revés).
- [ ] Los tests existentes de swap, bridge, lending, fiat, swidge y sda pasan sin cambios.
- [ ] `npm run lint`, `npm test` y `npm run build:types` pasan en los dos repos.

**Pruebas requeridas.** `wdk-wallet/tests/x402-protocol.test.js` y un `describe('getX402Protocol')` en `wdk/tests/wdk.test.js`.
**Entregables.** `wdk-wallet/tests/x402-protocol.test.js`; `wdk/src/wdk.js`, `wdk/src/wallet-account-with-protocols.js`, `wdk/tests/wdk.test.js`, `.d.ts` de esos archivos; nota en `wdk/README.md` si el README lista las categorías.
**Riesgos.** El cambio de `_buildProtocol` para x402 es una decisión que Tether puede querer distinta. Dejarlo explícito en la descripción del PR.

### C2 · Gobierno de x402 en `wdk-policies`

| | |
|---|---|
| Dueño | Dev 1 |
| Repos | `wdk-policies` (y `wdk-protocol-x402-evm` para `docs/compat.md` y `compat/`) |
| Rama | `feature/C2-x402-policies` |
| Depende de | C1 (dura) |
| Desbloquea | C3, D3 (duras) |

**Objetivo.** Que una policy pueda decidir sobre `authorizePayment` (origen y monto del intent) y sobre `signTypedData` (mensaje EIP-712), y que ambas se evalúen sobre la cuenta gobernada.

**Descripción.** `wdk-policies` envuelve cada cuenta en un proxy. Cuando se pide un protocolo con `getSwapProtocol(label)`, `getBridgeProtocol(label)`, etc., lo construye sobre ese proxy y lo envuelve también: cada método público del protocolo pasa por la policy. Para x402 falta registrar el getter nuevo en dos lugares: el mapa `PROTOCOL_CATEGORIES` de `src/policy-account-proxy.js` y la lista `DEFAULT_POLICY_EXCLUSIONS` de `src/constants.js` (los getters no se evalúan, el método sí).

Con eso, `authorizePayment` ya se gobierna por nombre. La policy ve el request completo en `args[0]`, con `args[0].intent.origin`, `args[0].intent.amount` (un `bigint`) y `args[0].intent.payTo`. Y como el protocolo se construye sobre el proxy, su llamada a `signTypedData` pasa por la policy: es la segunda evaluación. Hay dos consecuencias a probar y documentar. La primera: con cualquier policy sobre la cuenta, hay que permitir las dos operaciones explícitamente (deniega por defecto, código `NO_APPLICABLE_RULE`). La segunda: los argumentos se copian con `structuredClone`, así que un request con una función o un `Response` falla cerrado.

**Pasos sugeridos.**
1. Repetir la prueba de compatibilidad con `beta.3`: en `wdk-protocol-x402-evm/compat/` actualizar las versiones, correr `node sign-and-deny.mjs` y actualizar la tabla de `docs/compat.md`.
2. En `wdk-policies`: agregar `getX402Protocol: 'x402'` a `PROTOCOL_CATEGORIES` y `'getX402Protocol'` a `DEFAULT_POLICY_EXCLUSIONS` (orden alfabético, entre `getVersion` e `isDeployed`). Registrar el método en `docs/policy-exclusions-audit.md`.
3. Escribir los tests en `tests/wdk-policy.test.js` con una subclase de prueba de `X402Protocol` (la clase base real de C1).
4. Agregar una sección x402 al README con las dos reglas de ejemplo y la advertencia de `_`-members.
5. `npm run build:types`, `npm run lint`, `npm test`.

**Entra.** Getter y categoría. Tests de las dos evaluaciones, del default-deny y de los argumentos no clonables. Compat con `beta.3`. Documentación.
**No entra.** Cambiar el motor de evaluación. Plantillas de policies.

**Contrato que expone.** `account.getX402Protocol(label)` gobernado: devuelve un protocolo envuelto cuyo `authorizePayment` evalúa la policy.
**Contrato que consume.** `X402Protocol` y `getX402Protocol` reales (C1).

**Criterios de aceptación**
- [ ] `docs/compat.md` lista `wdk-policies` `1.0.0-beta.3` y `compat/sign-and-deny.mjs` imprime `A1 OK` con esa versión.
- [ ] Una regla `ALLOW` con `operation: 'authorizePayment'` y la condición `args[0].intent.origin === <origen>` permite el origen y **deniega otro** con `PolicyViolationError`. El método real no se llama (espía con 0 llamadas).
- [ ] La condición recibe `args[0].intent.amount` como `bigint` y una regla `amount <= X` permite o deniega según el monto.
- [ ] Con una policy sobre la cuenta y sin regla para `authorizePayment`, la llamada lanza `PolicyViolationError` con `code: 'NO_APPLICABLE_RULE'`.
- [ ] Una regla `DENY` sobre `signTypedData` hace fallar la llamada **desde dentro** de `authorizePayment` con `PolicyViolationError` y la causa (`policyId`, `ruleName`) intacta.
- [ ] Un método público extra en la subclase de prueba queda gobernado (default-deny): documenta la decisión 6.
- [ ] Un request con una función dentro lanza `PolicyConfigurationError` y no llega al protocolo.
- [ ] Sin policies registradas, `getX402Protocol` devuelve el protocolo sin proxy y `authorizePayment` corre igual.
- [ ] `account.simulate.getX402Protocol(label).authorizePayment(request)` evalúa la policy sin ejecutar el protocolo (si el espejo `simulate` no cubre el getter, se documenta y se abre una nota para Tether).
- [ ] Los 189 tests existentes pasan sin cambios. `npm run lint` y `npm run build:types` pasan.

**Pruebas requeridas.** Nuevo `describe('x402')` en `wdk-policies/tests/wdk-policy.test.js`.
**Entregables.** `src/policy-account-proxy.js`, `src/constants.js`, `docs/policy-exclusions-audit.md`, `README.md`, tests, `.d.ts` de los archivos tocados; `wdk-protocol-x402-evm/compat/` y `docs/compat.md`.
**Riesgos.** `beta.3` no está validada con firma y denegación (solo `beta.2` lo estaba): si el paso 1 falla, se avisa antes de seguir. El espejo `simulate` no se leyó entero: el criterio de `simulate` se confirma al implementar.

### C3 · Empaquetado de los tres forks y compatibilidad Node/Bare

| | |
|---|---|
| Dueño | Dev 1 |
| Repos | `wdk-wallet`, `wdk`, `wdk-policies`, `wdk-x402-demo` |
| Rama | `feature/C3-fork-packaging` |
| Depende de | C1, C2 (duras); D2 (blanda) |
| Desbloquea | J2 |

**Objetivo.** Instalar los tres forks y el módulo juntos, desde tarballs, con **una sola copia** de `@tetherto/wdk-wallet`, y comprobar que corren en Node y en Bare de escritorio.

**Descripción.** Core reconoce la clase base con `instanceof`. Si el módulo, Core y `wdk-wallet-evm` resuelven dos copias distintas de `@tetherto/wdk-wallet`, `instanceof` falla sin avisar y el protocolo no se encuentra. Esta tarea lo prueba como lo instalaría un tercero: se arma el tarball de cada fork con `pnpm pack`, se instalan en la demo y se fuerza una sola copia con un override.

La spec reporta diferencias entre Node y Bare en tipos y metadata (SP8b, SP11) y una prueba de Bare acotada. Por eso hay un humo mínimo en cada runtime. Lo que más importa en Bare es que `structuredClone` copie un request con `bigint`, porque `wdk-policies` lo usa en cada llamada.

**Pasos sugeridos.**
1. Escribir `wdk-x402-demo/scripts/install-forks.js`, con el mismo estilo que `install-module.js`: `pnpm pack` de los tres forks a `.pack/`, `pnpm add` de los tarballs sin guardarlos (pnpm no tiene `--no-save`: el script restaura `package.json`, el lockfile y `pnpm-workspace.yaml` al terminar) y un override de `@tetherto/wdk-wallet` mientras instala (pnpm no une el pedido del registro de `wdk-wallet-evm` con el tarball del fork). Si D2 ya lo escribió, revisarlo y completarlo.
2. Escribir `scripts/check-single-wallet.js`: recorre `node_modules` siguiendo los enlaces (sirve con la disposición de pnpm y la de npm) y falla si alcanza más de una copia real de `@tetherto/wdk-wallet`. Los restos que nada alcanza no cuentan.
3. Correr `npm ci`, `npm run lint`, `npm test` y `npm run build:types` en cada fork limpio.
4. Humo en Node (22.21 o superior y 24): registrar una subclase de `X402Protocol` desde `@tetherto/wdk-wallet/protocols` con `wdk.registerProtocol`, pedirla con `getX402Protocol`, y llamar `authorizePayment` permitido y denegado.
5. El mismo humo en Bare de escritorio, más `structuredClone` de un request con `bigint`. Documentar cómo se corre.
6. Anotar en `wdk-protocol-x402-evm/docs/compat.md` los commits exactos de los tres forks y las versiones de Node y Bare.

**Entra.** Script de instalación de forks, chequeo de copia única, matriz Node/Bare, `docs/compat.md`.
**No entra.** Cambiar código de los forks (si algo falla, se vuelve a C1 o C2). Pruebas en móviles.

**Contrato que expone.** `pnpm run install:forks` y `pnpm run check:single-wallet` en la demo. Los usa J2.
**Contrato que consume.** Los tarballs de C1 y C2; `X402ProtocolEvm` (D1) si ya está.

**Criterios de aceptación**
- [ ] `pnpm run install:forks` instala los tres forks desde tarballs y **no modifica** el `package.json` de los forks ni deja rutas de esta máquina en el de la demo.
- [ ] `pnpm run check:single-wallet` pasa con una sola instalación de `@tetherto/wdk-wallet`, y **falla** si se fuerza una segunda.
- [ ] Con los tarballs instalados, `getX402Protocol` devuelve la subclase registrada (prueba `instanceof` en vivo).
- [ ] `npm ci`, `npm run lint`, `npm test` y `npm run build:types` pasan en los tres forks.
- [ ] El humo pasa en Node 22.21 o superior y en Node 24: flujo permitido y rechazo de policy con **0 firmas**.
- [ ] El humo pasa en Bare de escritorio, incluido `structuredClone` con `bigint`, y queda documentado cómo correrlo.
- [ ] `docs/compat.md` lista los commits de los forks, `wdk-wallet-evm` `1.0.0-beta.29`, Node y Bare.

**Pruebas requeridas.** Los dos scripts anteriores y un humo en `wdk-x402-demo/controlled-cases/native-smoke.js`.
**Entregables.** `scripts/install-forks.js`, `scripts/check-single-wallet.js`, `controlled-cases/native-smoke.js`, scripts en `package.json` de la demo, `docs/compat.md`.
**Riesgos.** `bare-module-lexer` pide Node `^22.21` y A1 usó `22.13`. `wdk-wallet-evm` `beta.29` depende de `wdk-wallet` `beta.28`: hay que confirmar que `overrides` lo respeta.

---

## 5. Dev 2 · Módulo nativo y demo

Dueño de: protocolo nativo del módulo, autorizador nativo, demo nativa y casos de policy.

### D1 · Protocolo EVM nativo y autorizador nativo

| | |
|---|---|
| Dueño | Dev 2 |
| Repo | `wdk-protocol-x402-evm` |
| Rama | `feature/D1-native-protocol` |
| Depende de | C1 (blanda, con fake de la clase base) |
| Desbloquea | D2 (dura), D3, C3 (blandas) |

**Objetivo.** Que el módulo se pueda registrar como protocolo nativo de Core y que `createX402Client` lo use sin cambiar su interfaz HTTP.

**Descripción.** Hoy `createX402Client` crea un autorizador propio (`createAuthorizer`) con la cuenta que le pasa la app. En la Etapa 2 la autorización vive dentro de la cuenta gobernada: el cliente pide el protocolo a la cuenta (`account.getX402Protocol(label)`) y le llama `authorizePayment(request)`. Son dos piezas.

1. `X402ProtocolEvm`, una subclase de `X402Protocol` cuyo único método público es `authorizePayment`. Por dentro crea el `createAuthorizer` de la Etapa 1 con la cuenta que Core le entrega (la gobernada), así que su `signTypedData` pasa por la policy.
2. `createNativeAuthorizer({ networks, label })`, un `Authorizer` que el cliente ya sabe usar (`config.authorizer` existe). Elige la cuenta por `intent.network`, pide el protocolo y lo llama. Traduce dos casos a `rejected`: un protocolo no registrado (`PROTOCOL_UNAVAILABLE`) y una policy que deniega `authorizePayment` antes de entrar al protocolo (`POLICY_DENIED`, con la causa). La denegación de `signTypedData` no llega acá: el autorizador de la Etapa 1 ya la libera como `rejected`.

`createX402Client` **no cambia**: se le inyecta el autorizador nativo. El módulo no debe exigir `@tetherto/wdk-wallet` a quien lo usa sin Core (la Etapa 1): la parte nativa va en una entrada aparte, `wdk-protocol-x402-evm/native`, y `@tetherto/wdk-wallet` es dependencia de pares.

**Pasos sugeridos.**
1. Escribir `tests/fakes/fake-x402-protocol-base.js` (la clase base con la firma acordada) y una cuenta de prueba que simula la gobernada: lanza un error con `name: 'PolicyViolationError'`, cuenta firmas y expone `getX402Protocol`.
2. Implementar `X402ProtocolEvm` en `src/native/x402-protocol-evm.js` y sus tests.
3. Implementar `createNativeAuthorizer` en `src/native/create-native-authorizer.js` y sus tests.
4. Agregar la entrada `./native` a `exports` de `package.json`, `@tetherto/wdk-wallet` como `peerDependency` y `devDependency` con versión exacta (`1.0.0-beta.28`), y `src/native` a `files`.
5. Cuando C1 esté listo, reemplazar el fake por la clase real sin cambiar la firma.
6. Probar el cliente completo con el autorizador nativo y fakes: dos pagos y el tercero bloqueado.
7. `pnpm run lint`, `pnpm test`, `pnpm run build:types`, `pnpm pack --dry-run`.

**Entra.** `X402ProtocolEvm`, `createNativeAuthorizer`, entrada `./native`, dependencia de pares, tests, tipos, sección en el README.
**No entra.** Cambiar `createX402Client` o `createAuthorizer`. Registrar el protocolo en Core (D2). Policies reales (D3).

**Contrato que expone.** `X402ProtocolEvm` (`new X402ProtocolEvm(account, { network, assets, rules, budget })`) y `createNativeAuthorizer({ networks, label })` desde `wdk-protocol-x402-evm/native`.
**Contrato que consume.** `X402Protocol` (C1 o su fake), `createAuthorizer` (A3), `PaymentError` y `PROTOCOL_UNAVAILABLE`.

**Criterios de aceptación**
- [ ] `X402ProtocolEvm` extiende `X402Protocol` y su `authorizePayment` devuelve lo mismo que `createAuthorizer`: el tercer pago de 0,02 con tope diario de 0,05 da `DAILY_BUDGET_EXCEEDED` y el mismo `paymentId` con otro recurso da `PAYMENT_ID_CONFLICT`.
- [ ] El prototipo de `X402ProtocolEvm` solo tiene `constructor` y `authorizePayment` (prueba con `Object.getOwnPropertyNames`).
- [ ] Funciona con una cuenta que oculta los miembros `_` (un `Proxy` de prueba).
- [ ] `createNativeAuthorizer` elige la cuenta por `intent.network` y llama `getX402Protocol(label)`.
- [ ] Protocolo no registrado (`getX402Protocol` lanza): `rejected` con `PROTOCOL_UNAVAILABLE`, `cause` preservada, **0 reservas y 0 firmas**.
- [ ] Una policy que deniega `authorizePayment` (el error sale antes de entrar al protocolo): `rejected` con `POLICY_DENIED`, `cause` preservada, **0 reservas y 0 firmas**.
- [ ] Una policy que permite `authorizePayment` y deniega `signTypedData`: `rejected` con `POLICY_DENIED`, causa preservada, **0 firmas** y la reserva liberada como `rejected` (`store.get` da `status: 'rejected'`).
- [ ] Un error inesperado que no es de policy se relanza (el cliente deja el pago `pending`).
- [ ] Sin policies, los límites del módulo siguen activos: `ORIGIN_NOT_ALLOWED` y `DAILY_BUDGET_EXCEEDED` con **0 firmas**.
- [ ] `createX402Client` con `authorizer: createNativeAuthorizer(...)` y fakes: dos `settled` y el tercero `rejected`, con la misma firma de `client.fetch`.
- [ ] `import { createX402Client } from 'wdk-protocol-x402-evm'` funciona sin `@tetherto/wdk-wallet` instalado (prueba con el tarball de `pnpm pack` en una carpeta vacía).
- [ ] Los 249 tests existentes pasan. `pnpm pack --dry-run` incluye `src/native`.

**Pruebas requeridas.** `tests/x402-protocol-evm.test.js` y `tests/native-authorizer.test.js`, más un caso en `tests/client.test.js`.
**Entregables.** `src/native/x402-protocol-evm.js`, `src/native/create-native-authorizer.js`, `native.js` (entrada del subpath), `package.json`, `tests/fakes/fake-x402-protocol-base.js`, tipos, README.
**Riesgos.** La detección de la denegación por `error.name === 'PolicyViolationError'` ya la usa el autorizador de la Etapa 1 (A1): si Tether cambia el nombre, se rompe en los dos lados. Al reemplazar el fake por la clase real, la firma tiene que ser idéntica.

### D2 · Demo nativa con WDK Core real

| | |
|---|---|
| Dueño | Dev 2 |
| Repo | `wdk-x402-demo` |
| Rama | `feature/D2-native-demo` |
| Depende de | D1, C1 (duras); C2 (blanda) |
| Desbloquea | D3, J2 (y C3, blanda) |

**Objetivo.** Un cliente `with-wdk-native.ts` que paga con una cuenta WDK real de Core (no con una cuenta de `viem`), con las mismas reglas y el mismo formato de salida que `with-module.ts`.

**Descripción.** La demo de la Etapa 1 usa un reemplazo (`demo-account.ts`, una cuenta de `viem`). La Etapa 2 tiene que correr con el stack real: `@tetherto/wdk` (Core), `@tetherto/wdk-wallet-evm` y los forks instalados desde tarballs. El cliente crea `new WDK(seed)`, registra la wallet EVM, obtiene la cuenta, le registra `X402ProtocolEvm` y crea el cliente con `createNativeAuthorizer`. La app sigue llamando `client.fetch(url, { paymentId })`: la interfaz HTTP no cambia.

La semilla viene de una variable de entorno y nunca va en el código ni en los ejemplos. Una cuenta nueva tiene una dirección nueva: el script imprime la dirección para fondearla con USDC de Base Sepolia.

**Pasos sugeridos.**
1. Escribir `scripts/install-forks.js`, con el mismo estilo que `scripts/install-module.js` (tarball a `.pack/`, `pnpm pack`, `pnpm add` sin guardar y un override de `@tetherto/wdk-wallet` mientras instala). C3 lo revisa y lo completa.
2. Agregar `.env.example` con `BUYER_SEED_PHRASE` vacío, sin valores reales.
3. Escribir `clients/with-wdk-native.ts`: `WDK`, `registerWallet`, `getAccount`, `account.registerProtocol('x402', X402ProtocolEvm, config)`, `createNativeAuthorizer`, `createX402Client`.
4. Verificar que `wdk.getAccount` devuelve la **misma** cuenta ya decorada en cada llamada: el cliente la pide más de una vez y el registro por cuenta no debe perderse. Si Core no la cachea, avisar a Dev 1 (C1).
5. Tres intentos con el mismo formato de salida, `budgetId` propio (`native`) y almacén `data/native.sqlite`.
6. README: cómo instalar los forks, cómo correr y cómo fondear. `pnpm run typecheck`.

**Entra.** `clients/with-wdk-native.ts`, `scripts/install-forks.js`, README y variables de ejemplo.
**No entra.** Policies reales (D3). Cambiar `manual.ts` o `with-module.ts`. Pruebas de Bare (C3).

**Contrato que consume.** `X402ProtocolEvm` y `createNativeAuthorizer` (D1), `getX402Protocol` de Core (C1), el SQLite de la Etapa 1 y `GET /report`.

**Criterios de aceptación**
- [ ] `pnpm run install:forks` instala los forks y el módulo desde tarballs y corre sin acceder al código fuente de ninguno.
- [ ] `node --env-file=.env clients/with-wdk-native.ts`, con precio 0,02 y tope 0,05: dos pagos con IDs distintos y el tercero bloqueado antes de firmar. Contra el vendedor simulado queda verificado por prueba automática; contra Base Sepolia, por hash.
- [ ] Imprime `attempt <n> | <paymentId> | <status> | <detail>` y `signatures: <n>`, igual que `with-module.ts`.
- [ ] Usa un `budgetId` propio, independiente del de `manual.ts` y `with-module.ts`.
- [ ] La cuenta es una cuenta WDK real obtenida con `wdk.getAccount`, no una cuenta de `viem`.
- [ ] `BUYER_SEED_PHRASE` solo se lee del entorno. `grep` de la semilla, claves y firmas en el código y en la salida: 0 resultados.
- [ ] `pnpm run typecheck` y `pnpm run lint` pasan.

**Pruebas requeridas.** `clients/with-wdk-native.test.js`, con el vendedor simulado y un RPC falso, igual que `with-module.test.js`.
**Entregables.** `clients/with-wdk-native.ts`, `clients/with-wdk-native.test.js`, `scripts/install-forks.js`, `package.json`, `.env.example`, README.
**Riesgos.** Fondear una cuenta nueva con USDC de testnet puede demorar. Si `wdk.getAccount` no cachea la cuenta, el registro por cuenta se pierde y cambia la forma de registrar (C1).

### D3 · Casos de policy nativos y modo sin policies

| | |
|---|---|
| Dueño | Dev 2 |
| Repo | `wdk-x402-demo` |
| Rama | `feature/D3-native-policy-cases` |
| Depende de | D2, C2 (duras) |
| Desbloquea | J2 |

**Objetivo.** Demostrar con pruebas ejecutables las dos evaluaciones de policy en el flujo nativo, y que sin policies siguen vigentes los límites del módulo.

**Descripción.** Es la evidencia que pide la spec para la Etapa 2. Cada caso corre con Core, una cuenta de `wdk-wallet-evm` real, `wdk-policies` real, el SQLite de la demo y el vendedor simulado. Para contar firmas de verdad, un middleware de Core envuelve el `signTypedData` de la cuenta cruda **antes** de `WdkPolicies.attach`: así el contador queda por debajo de las policies y solo cuenta las firmas que la policy dejó pasar, igual que en A1.

Los casos:
1. **Registro:** con dos cuentas (índices 0 y 1), `getX402Protocol` entrega a cada una el protocolo ligado a su propia dirección.
2. **Policy por origen:** el módulo permite el origen del vendedor; una policy sobre `authorizePayment` lo deniega.
3. **Policy sobre la firma:** una policy permite `authorizePayment` y deniega `signTypedData`.
4. **Sin policies:** el tercer pago y un origen no permitido se bloquean por los límites del módulo.
5. **Default-deny:** una policy sin regla para `authorizePayment` también bloquea.
6. **Protocolo no registrado:** error de integración antes de reservar.

**Pasos sugeridos.**
1. Armar un helper `controlled-cases/native/setup.js` con Core, la cuenta, el contador de firmas, el almacén SQLite temporal y el vendedor simulado.
2. Escribir cada caso como un test en `controlled-cases/native/`.
3. Verificar en cada caso de rechazo las tres cosas: firmas, filas del almacén y peticiones al vendedor.
4. README: qué prueba cada caso y cómo correrlos (`pnpm run test:native`).

**Entra.** Los seis casos con sus pruebas y el helper.
**No entra.** Cambiar el código de los forks o del módulo (si falla, se vuelve a C1, C2 o D1). Pruebas en Base Sepolia (J2).

**Contrato que consume.** Todo lo anterior, reales y sin fakes.

**Criterios de aceptación**
- [ ] **Registro:** `getX402Protocol('x402')` es una `X402ProtocolEvm` y cada una de las dos cuentas obtiene el protocolo ligado a su dirección.
- [ ] **Policy por origen:** el pago termina en `rejected` con `POLICY_DENIED`, `error.cause` es un `PolicyViolationError` con `policyId` y `ruleName` intactos, **0 firmas, 0 filas en el almacén y 0 peticiones autorizadas** al vendedor (solo el 402 inicial).
- [ ] **Policy sobre la firma:** `rejected` con `POLICY_DENIED`, causa preservada, **0 firmas**, la fila del almacén en `rejected` con evidencia `rejected_before_signing`, y `getReserved` vuelve a `0n`.
- [ ] Tras ese rechazo, el mismo presupuesto permite un pago nuevo con otro `paymentId` (la reserva se liberó de verdad).
- [ ] **Sin policies:** el tercer pago devuelve `DAILY_BUDGET_EXCEEDED` y un origen fuera de la lista devuelve `ORIGIN_NOT_ALLOWED`, ambos con **0 firmas**.
- [ ] **Default-deny:** una policy sin regla `authorizePayment` rechaza con `POLICY_DENIED` y la causa lleva `code: 'NO_APPLICABLE_RULE'`.
- [ ] **No registrado:** `rejected` con `PROTOCOL_UNAVAILABLE`, **0 reservas y 0 firmas**.
- [ ] El contador de firmas cuenta por debajo de las policies (en el caso permitido da 1; prueba de control).
- [ ] `pnpm run test:native`, `pnpm run lint` y `pnpm run typecheck` pasan.

**Pruebas requeridas.** `controlled-cases/native/*.test.js`.
**Entregables.** `controlled-cases/native/`, script `test:native`, README.
**Riesgos.** El middleware del contador tiene que registrarse antes de `WdkPolicies.attach`. Si se invierte el orden, el contador cuenta firmas que la policy bloqueó y los casos dan un falso resultado.

---

## 6. Tarea conjunta

### J2 · Integración nativa y evidencia

| | |
|---|---|
| Dueño | Ambos |
| Repos | Los cinco |
| Depende de | C3, D3 (duras) |
| Desbloquea | PRs a Tether |

**Descripción.** Se corre todo desde tarballs, sin fakes, y cada dev **valida lo del otro**: Dev 1 revisa D1, D2 y D3, y Dev 2 revisa C1, C2 y C3. El resultado es la evidencia de la Etapa 2 y el material para hablar con Tether: qué se probó en Base Sepolia, qué en entorno controlado y qué en Node y Bare.

**Criterios de aceptación** (spec, sección 5, Etapa 2)
- [ ] **Registro y policies:** con los tres forks empaquetados juntos, Core entrega el protocolo de la cuenta esperada. Una policy bloquea un origen permitido por el módulo con **0 reservas y 0 firmas**. Otra permite el intento y deniega `signTypedData` con **0 firmas**, causa preservada y reserva liberada.
- [ ] **Sin policies:** los límites del módulo siguen activos.
- [ ] **Demo nativa en Base Sepolia:** `with-wdk-native.ts` ejecuta el mismo `GET /report`, recibe el reporte y la transferencia se verifica por hash. Paga dos veces y bloquea la tercera antes de firmar.
- [ ] **Compatibilidad:** `lint`, `test` y `build:types` pasan en los tres forks y en el módulo.
- [ ] **Node y Bare de escritorio:** el flujo principal y un rechazo de policy pasan en los dos runtimes.
- [ ] **Regresión de la Etapa 1:** `manual.ts` y `with-module.ts` siguen funcionando sin cambios.
- [ ] El README de la demo distingue qué salió de testnet y qué de un entorno controlado.
- [ ] Existen las descripciones de PR de los cinco repos y la lista de decisiones a acordar con Tether (nombres, tipos, empaquetado, secuencia de publicación).

---

## 7. Definition of Done (todas las tareas)

Aplica la de la Etapa 1 (`docs/task-split.md`, sección 9), más:

- [ ] En cada fork se siguen las reglas de su `AGENTS.md`: archivos en kebab-case, extensión `.js` en los imports, miembros privados con `_` y `@private`, encabezado de copyright, JSDoc.
- [ ] Ramas `feature/<ID>-<slug>` y commits convencionales, en inglés.
- [ ] Solo se commitean los `.d.ts` de los archivos tocados: los `types/` de `wdk-wallet` en upstream están desactualizados y `tsc` reescribe todos.
- [ ] Los forks no cambian su `package.json` para apuntar a rutas locales: los tarballs se instalan con `--no-save`.
- [ ] Sin secretos, semillas ni claves en el código, los ejemplos o la salida.
- [ ] Revisado por el otro dev antes de mergear a `main` del fork.
