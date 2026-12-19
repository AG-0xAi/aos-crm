# Permisos del marketplace por cliente

Fecha: 19 de diciembre de 2026. Implementa el contrato `apps-permisos` (CRM-065, R1 a R4).

Betty es la base para dar servicio a empresas: cada cliente tiene su espacio y, además, apps a medida
que resuelven sus problemas. Este documento explica cómo el operador decide **qué cliente puede ver e
instalar cada app**. La pantalla para hacerlo con clics va en otro track; mientras tanto se hace con las
operaciones del panel de administración descritas en §3.

No contiene credenciales. El fork es público: nunca pegues aquí claves, tokens ni comandos de
instalación con claves.

## 1. Las tres disponibilidades

Cada app registrada en el servidor tiene una disponibilidad:

| Disponibilidad | Quién la ve y puede instalarla |
| --- | --- |
| `ALL` | Todos los espacios del servidor. Es el comportamiento de siempre para las apps listadas. |
| `GRANTED` | Solo los espacios a los que el operador les dio una habilitación. |
| `NONE` | Nadie, salvo los espacios donde ya está instalada. |

Una habilitación es un par (app, espacio) con quién la dio y cuándo. Dar una habilitación dos veces es
lo mismo que darla una vez.

**Una sola regla en todas las rutas.** Un espacio puede ver e instalar una app si es `ALL`, o es
`GRANTED` y tiene habilitación, o ya la tiene instalada. La misma regla decide el catálogo del
marketplace, el detalle de la app, las tres formas de instalar por identificador
(`installApplication`, `installMarketplaceApp` y `triggerInstallApplication`) y las herramientas del
saludo de Betty (`list_templates`, `install_template` y `explore_betty`). El catálogo público, el que ve
quien no ha iniciado sesión, solo muestra apps `ALL`.

Una app que viene del registro público (NPM) además necesita estar **listada** por el operador, igual que
antes; la habilitación de un espacio sí le basta a ese espacio.

## 2. Valores iniciales

- Las apps que ya estaban listadas pasan a `ALL`.
- Finanzas (el TARBALL `e591c455-b58d-471b-9b56-99d444b33c0c`) pasa a `ALL`: sigue alcanzable desde
  cualquier espacio, como hoy.
- Todo lo demás pasa a `NONE`.
- **Toda app nueva subida como TARBALL empieza en `NONE`.** Nadie la ve hasta que el operador decide.

El paso que lo hace en una instancia existente es un comando de espacio de la versión 2.51
(`upgrade:2-51:backfill-application-registration-availability`) y corre **una sola vez por instancia**.
Crea las tablas si faltan y guarda en `core."keyValuePair"` una fila con la clave
`betty.backfill-application-registration-availability`. Esa fila guarda, por cada app cuya
disponibilidad cambió, su id y el valor que tenía antes. Para deshacerlo (y después borrar esa fila si
quieres permitir una nueva ejecución):

```sql
UPDATE "core"."applicationRegistration" AS r
SET "availability" = p."availability"
FROM "core"."keyValuePair" AS kv,
  jsonb_to_recordset(kv."value") AS p("id" uuid, "availability" text)
WHERE kv."key" = 'betty.backfill-application-registration-availability'
  AND r."id" = p."id";
```

Se usa un comando de espacio y no solo uno de instancia porque la beta ya pasó el bloque de comandos de
espacio de la 2.51: un comando de instancia nuevo de esa versión se saltaría. El de instancia existe
también, para instalaciones nuevas, y hace lo mismo con `IF NOT EXISTS`.

### Despliegue

La actualización (`upgrade`) corre **antes** de que el servidor nuevo reciba tráfico. Así, cuando la
primera petición llega, el paso de arriba ya creó la columna de disponibilidad y la tabla de
habilitaciones y puso los valores iniciales. No cambies disponibilidades ni habilitaciones mientras la
actualización no haya terminado: el paso las reescribe una vez.

## 3. Quién cambia qué

Solo un administrador del servidor (`canAccessFullAdminPanel`) puede cambiar disponibilidades y
habilitaciones. Un usuario normal, aunque sea administrador de su espacio, recibe un rechazo y no cambia
nada. Las operaciones están en el endpoint `/admin-panel`:

| Operación | Qué hace |
| --- | --- |
| `setApplicationRegistrationAvailability(applicationRegistrationId, availability)` | Cambia la disponibilidad a `ALL`, `GRANTED` o `NONE`. |
| `grantApplicationRegistrationToWorkspace(applicationRegistrationId, workspaceId)` | Habilita un espacio. Idempotente. Devuelve nombre y subdominio del espacio. |
| `revokeApplicationRegistrationFromWorkspace(applicationRegistrationId, workspaceId)` | Quita la habilitación. Idempotente. |
| `findApplicationRegistrationGrants(applicationRegistrationId)` | Lista las habilitaciones de la app con nombre y subdominio de cada espacio. |

Dar una habilitación no cambia la disponibilidad: una habilitación sobre una app `NONE` o `ALL` queda
guardada pero no hace nada. Para que cuente, la app tiene que estar en `GRANTED`.

## 4. Flujo para la app a medida de un cliente

1. **Construir** la app en el repositorio privado del cliente. El código del cliente no entra en este
   fork.
2. **Registrarla como TARBALL** en el servidor. Queda en `NONE`: ningún espacio la ve, ni siquiera el del
   cliente. No hay ningún paso intermedio que la exponga a otros.
3. **Pasarla a `GRANTED`** con `setApplicationRegistrationAvailability`. Sigue sin verla nadie, porque no
   hay habilitaciones todavía.
4. **Habilitar el espacio del cliente** con `grantApplicationRegistrationToWorkspace`. Desde ese momento
   solo ese espacio la ve en su marketplace y puede instalarla.
5. **Instalar.** Hay dos caminos:
   - el operador la instala en el espacio del cliente, o
   - el cliente la instala solo desde su marketplace, o desde el saludo de Betty cuando la app es una
     plantilla del saludo (necesita el rol del espacio que gestiona aplicaciones; si no lo tiene, Betty le
     dice que pida a quien administra el espacio que la active).
6. **Comprobar** con `findApplicationRegistrationGrants` que la lista tiene solo los espacios previstos.

Para una app que vale para todos los clientes, pásala a `ALL` en el paso 3 y no hace falta habilitar a
nadie.

## 5. Revocar y qué se queda el cliente

Revocar quita la habilitación (`revokeApplicationRegistrationFromWorkspace`). **No desinstala nada**:

- Si el cliente ya la tenía instalada, la conserva con sus datos y sigue funcionando, y sigue viéndola en
  su catálogo mientras esté instalada.
- Si la desinstala, ya no puede volver a instalarla: sin habilitación vuelve a ser invisible para él.
- Los demás espacios no notan nada.

Si quieres cortar una app para todos los espacios nuevos pero respetar a los que ya la tienen, pásala a
`NONE`: se queda solo en los espacios donde está instalada.

## 6. Qué comprobar después de un cambio

- Con el token de un espacio sin habilitación, `findMarketplaceAppDetail` de la app responde «no
  encontrada» y las tres instalaciones por identificador la rechazan igual.
- Con el token del espacio habilitado, el detalle responde y la instalación avanza.
- El catálogo público (`publicMarketplaceApps`) no muestra la app mientras no sea `ALL`.

Las pruebas contra la base real están en
`packages/twenty-server/test/integration/application-registration/suites/marketplace-permissions.integration-spec.ts`
(dos espacios, el de Apple y el de YCombinator del sembrado de pruebas) y corren en la CI del fork.
