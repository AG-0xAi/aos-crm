# Permisos del marketplace por cliente

Fecha: 19 de diciembre de 2026. Implementa el contrato `apps-permisos` (CRM-065, R1 a R4).

Betty es la base para dar servicio a empresas: cada cliente tiene su espacio y, además, apps a medida
que resuelven sus problemas. Este documento explica cómo el operador decide **qué cliente puede ver e
instalar cada app**. Se hace desde la pantalla descrita en §3; las operaciones que usa por debajo están
en §4.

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

La regla vive dentro del servicio de instalación (`ApplicationInstallService.installApplication`), así que
**todo camino que actúa en nombre de un usuario pasa por ella**: instalar por id, `installMarketplaceApp`, la
instalación en cola (se vuelve a comprobar cuando el trabajo corre, así que una revocación entre encolar y
ejecutar la detiene), `install_template` y el intercambio de código OAuth. Un miembro de otro espacio que
autoriza el `clientId` de una app que no tiene habilitada recibe `access_denied` y no queda nada instalado,
ni siquiera una aplicación a medias. Pasa lo mismo si la instalación o la comprobación de acceso fallan por
cualquier otro motivo: `access_denied`, sin token y sin fila con versión; el motivo real queda en el log del
servidor. Solo los caminos del operador del servidor saltan la regla, con la
bandera explícita `bypassAccessCheck`: el comando `application:install` y la preinstalación de apps
(`isPreInstalled`, incluido el backfill). Las apps LOCAL (watcher de desarrollo) y los registros OAUTH_ONLY
no instalan código. En una LOCAL el intercambio OAuth funciona desde cualquier espacio, pero crea la fila de
aplicación **sin versión**, así que no cuenta como instalada si la app pasa después a TARBALL y queda en
`NONE`. Tener ya una fila de aplicación tampoco abre la puerta: en una app NPM o TARBALL, cada intercambio de
código vuelve a comprobar la regla, y un espacio con una fila sin versión y sin acceso recibe `access_denied`.
El que la tiene instalada de verdad (fila con versión) sigue entrando aunque se le revoque. Solo un registro OAUTH_ONLY recibe una fila con versión, como en el original. Una plantilla cuya fila de aplicación no tiene versión
no cuenta como instalada.

## 2. Valores iniciales

- Las apps listadas son `ALL` por defecto, sin escribir nada: una app listada que se crea después (instalación nueva, o una que el operador lista a propósito) se comporta como siempre.
- Finanzas (el TARBALL `e591c455-b58d-471b-9b56-99d444b33c0c`, no listado) recibe una fila `ALL`: sigue alcanzable desde
  cualquier espacio, como hoy.
- Todo lo demás queda sin fila de acceso: es `ALL` si está listada y `NONE` si no. Una app nueva del registro público tampoco
  tiene fila: el operador la abre con `setApplicationRegistrationAvailability`.
- **Toda app nueva subida como TARBALL empieza en `NONE`.** Nadie la ve hasta que el operador decide.

El paso que lo hace en una instancia existente es un comando de espacio de la versión 2.51
(`upgrade:2-51:backfill-application-registration-availability`) y corre **una sola vez por instancia**.
Crea las tablas si faltan (`applicationRegistrationAccess`, una fila por app con su disponibilidad, y
`applicationRegistrationGrant`; ninguna columna nueva en una tabla que ya existía) y guarda en
`core."keyValuePair"` una fila con la clave `betty.backfill-application-registration-availability`.
Esa fila guarda los ids de las apps a las que el paso escribió una fila de acceso `ALL` (solo Finanzas). Un bloqueo de transacción en la base evita que dos espacios iterados a la vez lo ejecuten dos veces. **Una app sin fila de acceso es `ALL` si está listada y `NONE` si no**; una fila de un administrador (`ALL`, `GRANTED` o `NONE`) manda sobre `isListed`. Para deshacerlo (y
después borrar esa fila si quieres permitir una nueva ejecución):

```sql
DELETE FROM "core"."applicationRegistrationAccess" AS a
USING "core"."keyValuePair" AS kv,
  jsonb_array_elements_text(kv."value") AS written("id")
WHERE kv."key" = 'betty.backfill-application-registration-availability'
  AND a."applicationRegistrationId" = written."id"::uuid;
```

Se usa un comando de espacio y no solo uno de instancia porque la beta ya pasó el bloque de comandos de
espacio de la 2.51: un comando de instancia nuevo de esa versión se saltaría. El de instancia existe
también, para instalaciones nuevas, y hace lo mismo con `IF NOT EXISTS`. Su `down()` borra las tablas y también
la fila marcadora, así que un `down` seguido de un `up` vuelve a ejecutar los valores iniciales.

### Despliegue

La actualización (`upgrade`) corre **antes** de que el servidor nuevo reciba tráfico. Así, cuando la
primera petición llega, el paso de arriba ya creó las tablas de disponibilidad y de
habilitaciones y escribió los valores iniciales. Nada lee esas tablas al arrancar: solo la regla de
acceso y las operaciones de administrador. No cambies disponibilidades ni habilitaciones mientras la
actualización no haya terminado: el paso las reescribe una vez.

## 3. Pasos en pantalla

Ajustes > Panel de administración > pestaña **Aplicaciones**. Los textos son los de la interfaz en
español. Solo la ve quien tiene acceso completo al panel de administración del servidor.

La lista muestra todas las apps del servidor, de cualquier origen, con su columna **Disponibilidad**
(«Todos los clientes», «Solo clientes habilitados» o «Nadie»; «—» en las apps de solo OAuth o si no se
pudo leer). El filtro **Fuente** sigue disponible para acotar.

### Cambiar quién puede instalar una app

1. Abre la app desde la lista.
2. En la pestaña **General**, sección **Quién puede instalarla**, elige la opción en **Disponibilidad**.
3. Espera el aviso «Disponibilidad guardada». Si falla, el selector sigue mostrando lo que hay guardado.

### Habilitar un cliente

1. En la misma ficha, sección **Clientes habilitados**, escribe el nombre o el subdominio del cliente.
2. Pulsa **Habilitar** en cada cliente que quieras. Los que ya lo están aparecen como «Habilitado».
3. La lista de abajo muestra cada cliente con la fecha y quién lo habilitó. «Usuario no disponible»
   significa que esa persona ya no es administradora del servidor.

Para buscar clientes hace falta además el permiso de suplantación del servidor. Sin él se ve la lista y
se puede quitar, pero no buscar.

La lista solo tiene efecto con «Solo clientes habilitados».

### Quitar un cliente

1. En la lista de clientes habilitados, pulsa **Quitar**.
2. Confirma. El aviso recuerda que las copias ya instaladas se quedan: no se desinstala nada.

Las apps de solo OAuth no instalan nada, así que su ficha lo indica y no ofrece selector ni lista.

## 4. Quién cambia qué

Solo un administrador del servidor (`canAccessFullAdminPanel`) puede cambiar disponibilidades y
habilitaciones. Un usuario normal, aunque sea administrador de su espacio, recibe un rechazo y no cambia
nada. Las operaciones están en el endpoint `/admin-panel`:

| Operación | Qué hace |
| --- | --- |
| `setApplicationRegistrationAvailability(applicationRegistrationId, availability)` | Cambia la disponibilidad a `ALL`, `GRANTED` o `NONE`. En un registro OAUTH_ONLY rechaza `GRANTED` y `NONE` con un error de entrada: no instala código y cualquier usuario puede autorizarlo, así que no tendrían efecto. |
| `findApplicationRegistrationAvailability(applicationRegistrationId)` | Lee la disponibilidad (`ALL` si está listada y `NONE` si no, cuando no hay fila). |
| `grantApplicationRegistrationToWorkspace(applicationRegistrationId, workspaceId)` | Habilita un espacio. Idempotente. Devuelve nombre y subdominio del espacio. |
| `revokeApplicationRegistrationFromWorkspace(applicationRegistrationId, workspaceId)` | Quita la habilitación. Idempotente. |
| `findApplicationRegistrationGrants(applicationRegistrationId)` | Lista las habilitaciones de la app con nombre y subdominio de cada espacio. Omite los espacios borrados. |

Dar una habilitación no cambia la disponibilidad: una habilitación sobre una app `NONE` o `ALL` queda
guardada pero no hace nada. Para que cuente, la app tiene que estar en `GRANTED`.

## 5. Flujo para la app a medida de un cliente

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

## 6. Revocar y qué se queda el cliente

Revocar quita la habilitación (`revokeApplicationRegistrationFromWorkspace`). **No desinstala nada**:

- Si el cliente ya la tenía instalada, la conserva con sus datos y sigue funcionando, y sigue viéndola en
  su catálogo mientras esté instalada.
- Si la desinstala, ya no puede volver a instalarla: sin habilitación vuelve a ser invisible para él.
- Los demás espacios no notan nada.

Si quieres cortar una app para todos los espacios nuevos pero respetar a los que ya la tienen, pásala a
`NONE`: se queda solo en los espacios donde está instalada.

## 7. Qué comprobar después de un cambio

- Con el token de un espacio sin habilitación, `findMarketplaceAppDetail` de la app responde «no
  encontrada» y las tres instalaciones por identificador la rechazan igual.
- Con el token del espacio habilitado, el detalle responde y la instalación avanza.
- El catálogo público (`publicMarketplaceApps`) no muestra la app mientras no sea `ALL`.

Las pruebas contra la base real están en
`packages/twenty-server/test/integration/application-registration/suites/marketplace-permissions.integration-spec.ts`
(dos espacios, el de Apple y el de YCombinator del sembrado de pruebas) y corren en la CI del fork.
