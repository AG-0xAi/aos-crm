# Barrido de marca (CRM-064)

Objetivo: que ningún nombre, logo, captura ni enlace del proyecto de origen llegue a un usuario de Betty. Este inventario cubre cada superficie que la spec `marca-barrido` pide (R2). Estado de cada entrada: **corregido** (en el diff de CRM-064), **ya limpio** (comprobado en el código) o **fuera de alcance** (con la razón).

Cómo se comprobó cada cosa está en la columna «Evidencia». Las imágenes se abrieron una por una; donde no se abrió, se dice.

## 1. Marketplace (R1)

| Superficie | Estado | Evidencia |
| --- | --- | --- |
| El catálogo que ve un usuario (`findManyMarketplaceApps`) traía solo registros NPM sincronizados del registro público (ej. «Last contact, by Twenty») y no traía Finanzas | corregido | `findManyListedCatalogCards` lee `isListed = true` de origen NPM **o TARBALL** (`marketplace-catalog-source-types.constant.ts`). Test: `application-registration-upsert-from-catalog.spec.ts` («read the user catalog from listed NPM and TARBALL»). |
| La sincronización del registro listaba por sí sola todo lo que importaba | corregido | `MarketplaceCatalogSyncService` pasa `isListed` = el interruptor `MARKETPLACE_CATALOG_SYNC_CRON_ENABLED`. Apagado (perfil beta) lo importado nace **sin listar**; encendido (default de origen, otras instalaciones) se comporta como antes. Test: `marketplace-catalog-sync.service.spec.ts`. |
| Registros ya sincronizados en la beta | corregido | Comando de workspace de la 2.51 `2-51-workspace-command-1795200000000-unlist-registry-synced-registrations.command.ts`. Un comando de instancia nuevo de la 2.51 no correria en una instancia cuyo cursor ya esta en el ultimo comando de workspace (`1795100000001`), porque el lector ordena fast, slow, workspace. Como paso de workspace va despues de ese cursor y corre. Guarda un marcador en `core.keyValuePair` (clave `betty.unlist-registry-synced-registrations`) con los ids afectados, asi que corre una sola vez por instancia. Solo toca registros NPM sin dueno (columna `workspaceId` IS NULL; en la entidad, `ownerWorkspaceId`). Reversible: el comando documenta el `UPDATE` que vuelve a listar los ids guardados. Un registro que el operador vuelve a listar despues queda listado. Tests en `2-51/__tests__` (incluida la secuencia con el lector real). |
| Detalle de app (`findMarketplaceAppDetail`, `publicMarketplaceAppDetail`) de un registro NPM sin listar | corregido | `isRegistrationVisibleToUsers` (NPM solo si `isListed`; TARBALL siempre, para enlaces compartidos). Tests: `is-registration-visible-to-users.util.spec.ts` y `marketplace-query.service.spec.ts` (NPM oculto, TARBALL visible, NPM listado a propósito visible). |
| `install_template` / `list_templates` / instalación y upgrade | ya limpio, sin tocar | Usan `findRegistrationByUniversalIdentifier` (registro directo), no el filtro de usuario. Test «keeps install lookups independent from the user catalog filter». |
| Regla para «el operador lista un NPM a propósito» | decisión | Listar (`isListed=true`) es el único gesto del operador; una vez que la sincronización ya no lista sola ni el upgrade deja nada listado, un NPM listado es por definición intencional y se muestra. No hay columna nueva. |
| Sincronización apagada en el perfil beta | ya limpio | `deploy/local/privacy.env:28` y `deploy/aws/ecs.tf:22` (`privacy_env`, aplicado a server, worker y one-off) ya traen `MARKETPLACE_CATALOG_SYNC_CRON_ENABLED=false`. El default de `config-variables.ts` queda en `true`: otras instalaciones no cambian, y la beta lo fija por entorno. |
| Mutación `syncMarketplaceCatalog` (la puede lanzar a mano un admin con permiso) | corregido por el mismo cambio | Con el interruptor apagado importa sin listar. |
| Constantes de apps de origen (`twenty-public-app-universal-identifiers`, vetted, billing-exempt) | ya limpio | Solo ordenan/marcan registros que un operador liste; no crean ni listan nada. La guarda las tiene en una lista con razón y falla ante cualquier otro archivo de marketplace que nombre una app de origen. |
| Portada del marketplace | corregido | Quitada (ver sección 2). No se inventó arte nuevo. |

## 2. Imágenes empaquetadas (`twenty-front`, `twenty-ui`)

Todas las portadas de «hero card» eran capturas del producto de origen (datos de ejemplo del origen, su interfaz, `api.twenty.com`, `twentyMCP`). Se **quitó el componente de portada**: `SettingsDiscoveryHeroCard` ahora solo pinta su pie (las tres pantallas que lo usan con acción, Diseño, Diseño de página de registro y configuración de un canal de correo, conservan su tarjeta con el botón). Las páginas que solo tenían imagen perdieron el bloque. No hay recurso de Betty adecuado en `public/brand/**` (solo logotipos y ornamentos), así que se quitó en vez de sustituir.

| Archivo(s) | Qué muestra (abierto) | Estado |
| --- | --- | --- |
| `pages/settings/applications/assets/cover-{light,dark}.png` | Captura de una ficha de app y tabla de empresas con personas de ejemplo del origen | corregido (borrado) |
| `pages/settings/members/assets/cover-*.png` | Captura de lista de miembros, avatares de ejemplo | corregido (borrado) |
| `modules/settings/developers/assets/cover-*.png` | Captura con `https://api.twenty.com/rest/companies` y `twentyMCP` | corregido (borrado) |
| `pages/settings/layout/assets/cover-*.png` | Captura del menú lateral y comandos del origen | corregido (borrado) |
| `modules/settings/data-model/assets/cover-*.png` | Diagrama de objetos con datos de ejemplo | corregido (borrado) |
| `pages/settings/communications/assets/{cover,channel-setup-cover}-*.png` | Captura de bandeja de correo (la primera abierta; la segunda no se abrió, misma familia) | corregido (borrado) |
| `modules/settings/mcp/assets/mcp-cover-*.png` | Captura de logos de clientes MCP | corregido (borrado) |
| `public/images/ai/ai-{skills,tools}-cover-*.png` | Captura de la conversación de IA del origen (skills abierta; tools no) | corregido (borrado) |
| `modules/settings/data-model/object-details/assets/record-page-layout-cover-*.png` | Captura del editor de página de registro | corregido (borrado) |
| `modules/settings/billing/assets/cover-*.png` | «Early Adopter Pricing», arte del origen; no lo importaba ningún código | corregido (borrado, estaba muerto) |
| `pages/settings/applications/assets/standard-illustrations/*.webp`, `custom-illustrations/*.webp` | Capturas del producto de origen (kanbans abierta: «Track your Opportunities in Kanbans», sidebar con la empresa de ejemplo). Las demás no se abrieron una a una; se borraron con su familia | corregido (borrados; las constantes quedan como listas vacías) |
| `modules/settings/app-preferences/assets/built-in-account-apps/{google,outlook,imap}-cover.webp` | Captura de la ficha de persona del origen (google abierta; las otras dos no) | corregido (borrados; se quitó `coverImage` del tipo) |
| `modules/applications/assets/{standard,custom}-logo.webp` | Baldosa azul / naranja con cuadrados redondeados, sin letras ni marca | ya limpio |
| `public/images/placeholders/**` (fondos y «moving image», claro y oscuro) | Objetos isométricos genéricos sin texto ni marca. Abiertos: 404, 500, error_index, no_call_recording, no_record (claro, oscuro y fondo), no_widgets. El resto, por prefijo, no se abrió uno a uno | ya limpio |
| `public/images/onboarding/trust-badges/{gdpr,soc2}.png` | Sellos GDPR y AICPA SOC (soc2 abierto) | ya limpio de marca de origen. **Pregunta al fundador**: son declaraciones de cumplimiento; decidir si Betty puede mostrarlas |
| `public/images/onboarding/import-preview/star.svg` | Estrella simple (máscara CSS) | ya limpio |
| `modules/settings/mcp/assets/mcp-clients/*`, `model-context-protocol-logo.svg`, `built-in-account-apps/{google,outlook,imap}.svg` | Logos de terceros (Claude, Cursor, VS Code, Google...) y el protocolo MCP | ya limpio (no son del origen) |
| `modules/settings/data-model/assets/{ArrowRight,OneToMany,OneToOne}.svg`, `IconListViewGrip/list-view-grip.svg` | Glifos de diagrama | ya limpio |
| `public/images/integrations/*` | Logos de terceros (Airtable, Stripe...) | sin uso en el código; sin cambios |
| `modules/object-core/workflows/docs/acceptance-images/*.png` | Material de documentación interna, no se importa | fuera de alcance (no llega al usuario) |
| `twenty-ui/src/assets/themes/{dark,light}-noise.*` | Textura de ruido | ya limpio |
| `public/brand/**` | Arte de Betty | propio |

## 3. Datos de ejecución de un workspace real

| Superficie | Estado | Evidencia |
| --- | --- | --- |
| Apps preinstaladas | ya limpio | Solo se preinstala lo que el operador marca `isPreInstalled` (flag de registro, ver `updateGlobal`). No se consultó la base de la beta; si hubiera una app de origen preinstalada, su detalle ya no se sirve (sección 1) pero seguiría instalada: revisar en el panel de administración. |
| Aplicación estándar | ya limpio | Se muestra como «Standard» (`TWENTY_STANDARD_APPLICATION_NAME`). |
| Objetos, vistas, skills y agentes estándar | ya limpio | Texto pasa por la guarda de CRM-019/037; las skills de Betty se siembran con comandos 2-51. No se arrancó un workspace real aquí (sin contenedores): comprobado en código, no en pantalla. |
| Registro «Twenty CLI» (cliente OAuth de la CLI de desarrolladores) | fuera de alcance | Está en `workspace-manager/...`, fuera de los paths permitidos de esta pista; solo lo ve quien autoriza la CLI. Ya tiene entrada en la lista de la guarda con su razón (CRM-019). |
| Texto «keyword `twenty-app`» en la pantalla de desarrolladores | fuera de alcance | Es la palabra clave técnica que el registro npm exige para publicar; no es marca mostrada. |

## 4. Mensajes del servidor para el usuario

ya limpio. La guarda de texto ya leía `msg\`...\`` en una línea; ahora hay una regla propia (`checkUserFriendlyMessages`) que lee `msg\`...\`` y `userFriendlyMessage` en varias líneas y en cualquier mayúscula. Sobre el árbol actual: 0 hallazgos (`node scripts/aos/verify-brand.mjs`).

## 5. OAuth y pantallas de autorización

ya limpio. `Authorize.tsx` usa `/brand/ornament/betty-hilo-corto.svg` y el icono de Betty; el navegador de CRM-019 lo mide (`runAuthorizePhase`). No se volvió a abrir en un navegador en esta pista (sin contenedores).

## 6. Correos

ya limpio. Las plantillas de `twenty-emails` pasan la guarda (`SCANNED_GLOBS` las incluye) y el catálogo de textos no trae el nombre de origen como mensaje (`grep` de `msgid` con «Twenty» en `en.po` de emails: sin resultados).

## 7. Enlaces de ayuda, documentación y novedades

ya limpio. No hay enlace de ayuda de respaldo: `useHelpCenterUrl` solo devuelve `HELP_CENTER_URL` del despliegue y las entradas se ocultan si no existe; la guarda rechaza cualquier host del origen en código enviado. En el navegador, CRM-019 comprueba que no hay Community ni Documentation (`runNavigationPhase`).

## 8. Pantallas del panel de administración del servidor

fuera de alcance (solo las ve el operador): no se cambian. No se cambiaron. La guarda de imágenes cubre `twenty-front/src` entero, así que también vigilaría cualquier imagen nueva que importen.

## Qué impide que vuelva (R3)

`scripts/aos/verify-brand.mjs` (y su `--self-test`) ahora falla ante:
- mensaje de usuario del servidor que nombra el proyecto de origen;
- constante o semilla de marketplace que nombre una app de origen (paquete `@twentyhq/`, el objeto de identificadores o cualquier UUID de la constante), salvo tres archivos con razón; y servicio de sync que no pase `isListed`;
- imagen empaquetada que importe `twenty-front/src` sin estar en `IMAGE_ALLOWLIST` (cada entrada con la razón de haberla revisado).

## Pendientes y riesgos

- **Caché del catálogo:** el comando de upgrade corre sin servicios Nest y no invalida la caché `marketplaceCatalog`. Tras el upgrade, reiniciar el servidor o cambiar cualquier flag de un registro (lo invalida) para que desaparezcan al instante; si no, caduca con la caché normal.
- **Detalle de una app de origen ya instalada:** corregido. `findMarketplaceAppDetail` recibe el workspace del que llama y sigue sirviendo el detalle de un registro NPM sin listar si ese workspace lo tiene instalado (pantalla de detalle, manifiesto y botones de enlace). Sin instalar, sigue oculto. Tests en `marketplace-query.service.spec.ts`. La consulta pública no pasa workspace, así que no cambia.
- **Detalle de un TARBALL sin listar:** se sigue sirviendo, a propósito: es lo que abre un enlace compartido de una app propia (Finanzas) aunque no figure en el catálogo. La instalación de plantillas tampoco depende del catálogo: `install_template` busca el registro por identificador y lo instala aunque esté sin listar (test en `templates.tool.spec.ts`).
- **Infraestructura:** la sincronización del registro ya estaba apagada en `deploy/local` y `deploy/aws` (`MARKETPLACE_CATALOG_SYNC_CRON_ENABLED=false`); no hace falta ningún cambio de infraestructura.
- **Prueba de integración existente** (`test/integration/.../marketplace-catalog-sync.integration-spec.ts`): con el interruptor por defecto (`true`) lista como antes; no está en los paths permitidos y no se pudo correr aquí. Lo confirma la CI.
- **Navegador (R4):** `crm-brand-e2e.test.mjs` y la fase `applications` no escriben en la base de datos: solo leen lo que el marketplace y la pestaña de instaladas muestran (sin texto, enlace, imagen ni tarjeta de origen). Pasan `node --check` pero no se ejecutaron (necesitan contenedores). El ocultado de NPM lo cubren los tests unitarios y la integración de la CI.
