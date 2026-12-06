# Auditoría de los tweaks contra documentación de Microsoft

> **Actualización 1.38.0:** el pase actual aplica **70 valores en Windows 11** y **61 en Windows 10**; `REGISTRY_TWEAKS` conserva **88** definiciones, incluidas las 18 excluidas para rollbacks antiguos. La tabla siguiente mantiene la auditoría histórica de los 70 IDs originales; los nueve valores nuevos se detallan al final.

**Versión auditada:** Ezuryseth 1.23.0; pase recortado en 1.27.0; `power-throttling` experimental en 1.30.0; dos valores de rendimiento añadidos en 1.31.0; política de apps en segundo plano añadida en 1.32.0; indicador GPU/CPU de solo lectura añadido en 1.33.0 sin valores de registro nuevos; recomendaciones de Inicio, Widgets y VRR añadidos en 1.34.0; detección de Windows 10/11 y política segura para portátiles en 1.35.0; optimización live-safe con un juego abierto en 1.36.0; tres preferencias/política reversibles añadidas en 1.38.0  
**Fecha:** 9 de noviembre de 2026  
**Alcance:** los 70 valores históricos de `REGISTRY_TWEAKS` en `src/system-tweaks.js`. Desde 1.38.0 el pase aplica **70 en Windows 11 y 61 en Windows 10** de `DEFAULT_TWEAKS`.  
**Naturaleza:** auditoría documental y de mecanismo. No es un benchmark A/B de FPS.  
**Vista en la app:** desde 1.30.0, **Advanced → Tweak audit** agrupa los valores aplicables del pase en **Performance**, **Privacy** y **UI/UX**, con filtros de propósito y de evidencia y los valores reales del registro. En Windows 10 muestra 61 y explica que nueve valores son exclusivos de Windows 11.

## Cómo leer los veredictos

| Código | Significado |
| --- | --- |
| **DF** | **Documentado y funcional.** Microsoft documenta el mecanismo, la política o el ajuste. No implica que el nombre exacto del valor de registro esté documentado, ni que mejore FPS. |
| **RC** | **Real pero condicional.** El mecanismo existe, pero depende de la app, la edición de Windows, el hardware o una función que debe estar activa. |
| **CU** | **Cosmético / UX.** Cambia la interfaz, el arranque, menús o notificaciones. No es una mejora de rendimiento en juegos. |
| **SO** | **Sin efecto / obsoleto / duplicado.** Microsoft lo declara no usado, la función fue retirada, o el valor es una copia que no controla el comportamiento efectivo. Candidato a eliminar. |
| **SD** | **Sin documentación oficial.** Es un valor de comunidad o de una versión concreta; puede funcionar, pero no hay evidencia documental suficiente. No debe venderse como mejora garantizada. |

**Resumen histórico de los 70:** 19 DF, 21 RC, 13 CU, 11 SO y 6 SD. En conjunto: 40 valores tienen un efecto documentado o condicional; 11 no deberían seguir en el pase por defecto; 13 son preferencias visuales/de interfaz; 6 carecen de documentación oficial. **Ninguno tiene evidencia de mejorar FPS**; la evidencia es de mecanismo, no de rendimiento en juegos. El pase actual usa **70 en Windows 11 (31 DF, 20 RC, 19 CU, 0 SO y 0 SD)** y **61 en Windows 10 (25 DF, 20 RC, 16 CU, 0 SO y 0 SD)**; `power-throttling` y **Ultimate Performance** quedan fuera como controles experimentales opt-in.

## Pase por defecto y control experimental desde 1.38.0

El pase aplica los **70** valores en Windows 11 y **61** en Windows 10. Se retiraron de `DEFAULT_TWEAKS` los 11 IDs de la sección “Candidatos a limpiar”, `power-throttling` y los seis SD restantes: `games-priority`, `games-gpu-priority`, `telemetry`, `error-reporting`, `remote-assistance`, `preinstalled-ever`, `activity-history`, `activity-upload`, `activity-feed-policy`, `activity-publish-policy`, `activity-upload-policy`, `power-throttling`, `feedback-requests`, `feature-management`, `settings-suggestions`, `welcome-tips`, `windows-tips` y `settings-tips`.

`power-throttling` se retiró del pase en 1.28.0 y en 1.30.0 recuperó la clave documentada: `HKLM\SYSTEM\CurrentControlSet\Control\Power\PowerThrottling`, valor `PowerThrottlingOff`. Ahora es exclusivamente un control **Experimental** de Advanced, con backup y restore; no forma parte de Optimize y no aparece en la vista Audit. Es una política real, pero global, con posible coste de consumo/calor y sin evidencia de FPS; por eso se clasifica **RC**, no como mejora de rendimiento. Los seis SD se retiraron por no tener documentación oficial suficiente; no se reclasifican como SO. Las 18 definiciones siguen en `REGISTRY_TWEAKS` para snapshots antiguos; `power-throttling` además alimenta el control experimental. En 1.31.0 se añadieron dos valores reversibles con mecanismo documentado: `network-throttling` (`NetworkThrottlingIndex=0xFFFFFFFF`, MMCSS/NDIS) y `ntfs-last-access` (`NtfsDisableLastAccessUpdate=1`, NTFS). Ambos requieren administrador y reinicio, se clasifican **RC** y no se presentan como FPS. En 1.32.0 se añadió `background-apps-policy` (`LetAppsRunInBackground=0`, AppPrivacy), una política documentada que deja el control de las apps UWP/Store al usuario; el valor anterior (2, Force Deny) bloqueaba sincronización/notificaciones. No afecta a apps Win32, requiere administrador y se clasifica **RC**. En 1.34.0 se añadieron `start-recommendations` (`Start_IrisRecommendations=0`) y `widgets` (`TaskbarDa=0`), ambos por usuario y reversibles; además `windowed-optimizations` ahora activa `VRROptimizeEnable=1` junto a `SwapEffectUpgradeEnable=1`. Start recommendations es privacidad, Widgets es UI/UX y VRR solo importa con una pantalla compatible. En 1.35.0 ambos se marcan como exclusivos de Windows 11: se aplican en Windows 11 y se omiten en Windows 10. En 1.38.0 se añadieron `taskbar-animations` (`TaskbarAnimations=0`) y `aero-shake` (`DisableAeroShake=1`), dos preferencias por usuario que reducen animaciones del shell y se clasifican **CU**; y `delivery-optimization` (`DODownloadMode=0`), una política documentada de Delivery Optimization que desactiva el peering y mantiene las descargas HTTP. Esta última requiere administrador, se clasifica **RC** y es privacidad/red, no FPS. El desglose queda en **31 DF, 20 RC, 19 CU, 0 SO y 0 SD** en Windows 11, y **25 DF, 20 RC, 16 CU, 0 SO y 0 SD** (61) en Windows 10.

**Ultimate Performance (opt-in, no cuenta en el pase):** la tarjeta experimental de Advanced usa la plantilla `e9a42b02-d5df-448d-aa00-03f14749eb61` con `powercfg -duplicatescheme`, guarda el plan activo y lo restaura al desactivar. No es un valor de registro, no entra en la auditoría de 70 y puede aumentar consumo/calor; no se presenta como FPS. [MS-POWERCFG]

## Agrupación por propósito en la app

La clasificación de evidencia responde “¿está documentado?”. La agrupación por propósito responde “¿para qué sirve?”. La app usa tres grupos disjuntos:

| Propósito | Total | Qué incluye |
| --- | ---: | --- |
| **Performance** | 11 | Mecanismos de captura, scheduling, presentación, MMCSS, energía o actividad de apps UWP en segundo plano. Es el único grupo relacionado con rendimiento, y aun así no promete FPS. |
| **Privacy** | 36 | Telemetría, publicidad, sugerencias, búsqueda, actividad, contenido y peering de actualizaciones. Protege privacidad; no es una mejora de juego. |
| **UI/UX** | 23 | Efectos visuales, input del puntero, menús, animaciones, notificaciones y reinicio de updates. Son preferencias, no rendimiento. |

**Performance (11):** `game-dvr`, `app-capture`, `game-dvr-policy`, `game-mode`, `windowed-optimizations`, `win32-priority`, `system-responsiveness`, `games-scheduling`, `network-throttling`, `ntfs-last-access`, `background-apps-policy`.

**Privacy (36):** `advertising-id`, `suggested-apps`, `preinstalled-apps`, `start-suggestions`, `start-recommendations`, `tips-suggestions`, `tailored-experiences`, `content-delivery`, `subscribed-content`, `oem-apps`, `search-cloud-msa`, `search-cloud-aad`, `search-history`, `bing-search`, `copilot-policy`, `recall`, `recall-policy`, `click-to-do`, `recall-snapshots`, `search-highlights`, `app-launch-tracking`, `recent-docs`, `language-access`, `input-collection`, `ink-collection`, `online-speech`, `contacts-harvest`, `telemetry-policy`, `tailored-policy`, `spotlight-policy`, `cloud-content`, `consumer-features-policy`, `error-reporting-policy`, `remote-assistance-policy`, `wifi-sense-policy`, `delivery-optimization`.

**UI/UX (23):** `visual-effects`, `min-animate`, `transparency`, `lock-screen-suggestions`, `welcome-experience`, `sync-provider-notifications`, `mouse-acceleration`, `mouse-threshold-1`, `mouse-threshold-2`, `game-bar-tips`, `widgets`, `task-view-button`, `chat-taskbar`, `taskbar-search-icon`, `file-extensions`, `startup-delay`, `menu-delay`, `copilot-button`, `account-notifications`, `startup-app-notifications`, `no-auto-restart`, `taskbar-animations`, `aero-shake`.

El grupo Performance contiene 2 DF y 9 RC. Es decir, pertenecer a Performance no equivale a mejorar rendimiento: los badges de evidencia siguen mostrando qué está documentado y qué es condicional.

## Clasificación explícita: evidencia real vs cosmético

La columna **Veredicto** de la tabla histórica completa es la marca individual. Este es el desglose de los 70 IDs:

### Evidencia real de mecanismo: 40

Incluye los valores que Microsoft documenta de forma directa (**DF**) o cuyo mecanismo existe pero depende de la app, edición, hardware o configuración (**RC**). No es evidencia de FPS.

- **DF (19):** `game-mode`, `start-recommendations`, `mouse-acceleration`, `mouse-threshold-1`, `mouse-threshold-2`, `advertising-id`, `tailored-experiences`, `search-cloud-msa`, `search-cloud-aad`, `search-history`, `search-highlights`, `app-launch-tracking`, `language-access`, `input-collection`, `contacts-harvest`, `tailored-policy`, `consumer-features-policy`, `error-reporting-policy`, `remote-assistance-policy`.
- **RC (21):** `game-dvr`, `app-capture`, `windowed-optimizations`, `win32-priority`, `system-responsiveness`, `games-scheduling`, `power-throttling`, `suggested-apps`, `preinstalled-apps`, `start-suggestions`, `tips-suggestions`, `content-delivery`, `subscribed-content`, `oem-apps`, `telemetry-policy`, `wifi-sense-policy`, `no-auto-restart`, `network-throttling`, `ntfs-last-access`, `background-apps-policy`, `delivery-optimization`.

De estos, solo una parte toca rendimiento de juegos: Game Mode, Game DVR/captura, optimizaciones de ventana, `Win32PrioritySeparation`, MMCSS (`SystemResponsiveness`, `Scheduling Category` y `NetworkThrottlingIndex`), NTFS last-access y la actividad de apps UWP en segundo plano. El resto es privacidad, input o contenido.

### Solo cosmético/UX: 13

`visual-effects`, `transparency`, `game-bar-tips`, `widgets`, `startup-delay`, `menu-delay`, `lock-screen-suggestions`, `welcome-experience`, `sync-provider-notifications`, `account-notifications`, `startup-app-notifications`, `taskbar-animations`, `aero-shake`.

Cambian animaciones, menús, avisos o contenido visual. Son preferencias válidas; no son optimizaciones de juego ni tienen evidencia de FPS.

### Sin efecto, obsoleto o duplicado: 11

`games-priority`, `games-gpu-priority`, `telemetry`, `error-reporting`, `remote-assistance`, `preinstalled-ever`, `activity-history`, `activity-upload`, `activity-feed-policy`, `activity-publish-policy`, `activity-upload-policy`.

### Sin documentación oficial suficiente: 6

`feedback-requests`, `feature-management`, `settings-suggestions`, `welcome-tips`, `windows-tips`, `settings-tips`.

Estos seis también se retiraron del pase por defecto en 1.29.0. Permanecen aquí como clasificación histórica y en `REGISTRY_TWEAKS` solo para rollback.

**Verificación de integridad histórica:** `REGISTRY_TWEAKS` tiene 70 IDs; la tabla tiene 70 filas, sin IDs faltantes, sobrantes ni duplicados. Conteos comprobados: 19 + 21 + 13 + 11 + 6 = 70. El pase actual usa 70: 31 + 20 + 19 + 0 + 0 = 70.

## Hallazgos principales

1. **`GPU Priority=8` no hace nada.** La documentación de MMCSS dice literalmente que la prioridad de GPU “no se usa” (`is not yet used`). No es HAGS ni una prioridad real de GPU. [MS-MCSS]
2. **`Priority=6` se ignora cuando `Scheduling Category=High`.** Microsoft indica que, para tareas con categoría High, `Priority` siempre se trata como 2. Los dos valores se contradicen: el 6 no aporta nada. [MS-MCSS]
3. **`SystemResponsiveness=10` y `Scheduling Category=High` solo afectan a apps que usan MMCSS.** Si el juego no registra sus hilos con `AvSetMmThreadCharacteristics`, el cambio no lo alcanza. El 10 es válido: por debajo de 10 se fuerza a 20. [MS-MCSS]
4. **`Win32PrioritySeparation=38` es un cambio real de scheduling, no un “FPS boost”.** 38 decimal es `0x26`, que reparte quanta 18/6 entre primer plano y fondo. Cambia la longitud del quantum, no la prioridad del proceso. Microsoft mantiene el valor por defecto 2 y no recomienda ajustarlo a ciegas. [MS-QUANTUM]
5. **`PowerThrottlingOff=1` no tiene configuración oficial documentada.** Microsoft Q&A lo describe como un ajuste no oficial que puede ser ignorado por futuras versiones; desactivarlo globalmente puede aumentar consumo y calor. [MS-QOS][MS-POWER-QA]
6. **La telemetría “off” no es universal.** `AllowTelemetry=0` solo está soportado en Enterprise, Education y Server. En Windows 11 Home/Pro equivale a 1 (Required). La copia HKCU no es la política efectiva. [MS-TELEMETRY]
7. **El reinicio automático es parcial.** `NoAutoRebootWithLoggedOnUsers=1` requiere `AUOptions=4` para el comportamiento clásico. La app no configura `AUOptions`, así que no puede prometer que Windows 11 no reinicie; las actualizaciones siguen activas. [MS-RESTART]
8. **Activity History/Timeline fue retirado en Windows 11.** Los cinco valores de actividad son legado para Windows 11; la configuración local puede existir, pero Timeline ya no está. [MS-DEPRECATED]
9. **Wi-Fi Sense solo está documentado para Windows 10.** `AutoConnectAllowedOEM=0` sigue siendo un valor real, pero no hay evidencia de que cambie algo en Windows 11. [MS-WIFI]
10. **Hay duplicados HKCU/HKLM.** Telemetría, error reporting y remote assistance se aplican dos veces. La política HKLM es la que manda; las copias HKCU no aportan y complican el rollback.

## Tabla completa

### Gaming, scheduling y presentación

| # | Tweak | Valor | Veredicto | Evidencia / lectura |
| --- | --- | --- | --- | --- |
| 1 | `game-dvr` | `GameDVR_Enabled=0` | RC | Desactiva la captura de Game DVR. Solo cambia algo si la captura estaba activa; si ya estaba off, no hay efecto. [MS-GAMEDVR-QA] |
| 2 | `app-capture` | `AppCaptureEnabled=0` | RC | Igual que el anterior: es el interruptor de captura en segundo plano, no un boost universal. [MS-GAMEDVR-QA] |
| 3 | `game-mode` | `AutoGameModeEnabled=1` | DF | Game Mode da prioridad a recursos del juego; Microsoft dice que la ganancia depende de cuánta actividad de fondo haya. [MS-GAMEMODE] |
| 4 | `visual-effects` | `VisualFXSetting=2` | CU | “Adjust for best performance” cambia animaciones y sombras. Puede liberar algo en equipos muy limitados, pero no es un tweak de FPS. |
| 5 | `transparency` | `EnableTransparency=0` | CU | Efecto puramente visual. |
| 18 | `mouse-acceleration` | `MouseSpeed=0` | DF | Desactiva “Enhance pointer precision”. Es un cambio de input real, no de rendimiento. |
| 19 | `mouse-threshold-1` | `MouseThreshold1=0` | DF | Forma parte del mismo ajuste de aceleración del puntero. |
| 20 | `mouse-threshold-2` | `MouseThreshold2=0` | DF | Forma parte del mismo ajuste de aceleración del puntero. |
| 21 | `windowed-optimizations` | `SwapEffectUpgradeEnable=1;VRROptimizeEnable=1` | RC | La función “Optimizations for windowed games” existe y la VRR optimization solo importa con una pantalla compatible. El registro no está documentado y solo aplica a DX10/11 en ventana; no es universal. |
| 22 | `game-bar-tips` | `ShowStartupPanel=0` | CU | Solo evita el panel de consejos de Game Bar. |
| 23 | `startup-delay` | `StartupDelayInMSec=0` | CU | Quita el retraso de apps de inicio; es UX de arranque, no gaming. |
| 24 | `menu-delay` | `MenuShowDelay=0` | CU | Menús instantáneos; cosmético. |
| 25 | `win32-priority` | `Win32PrioritySeparation=38` | RC | `0x26` = quanta 18/6; mecanismo real, beneficio gaming no demostrado. [MS-QUANTUM] |
| 26 | `system-responsiveness` | `SystemResponsiveness=10` | RC | MMCSS reserva 10% a tareas de baja prioridad; solo apps MMCSS. [MS-MCSS] |
| 27 | `games-priority` | `Priority=6` | SO | Con `Scheduling Category=High`, Microsoft fuerza Priority=2; el 6 se ignora. [MS-MCSS] |
| 28 | `games-scheduling` | `Scheduling Category=High` | RC | Categoría High de MMCSS; solo apps que usan MMCSS. [MS-MCSS] |
| 29 | `games-gpu-priority` | `GPU Priority=8` | SO | Microsoft: “This priority is not yet used”. [MS-MCSS] |
| 30 | `power-throttling` | `PowerThrottlingOff=1` | RC | Política documentada en `...\Control\Power\PowerThrottling`. Es global, puede subir consumo/calor y no tiene evidencia de FPS; desde 1.30.0 es opt-in experimental en Advanced, fuera del pase. [MS-POWER-QA] |
| 63 | `network-throttling` | `NetworkThrottlingIndex=0xFFFFFFFF` | RC | Quita el límite de paquetes por milisegundo que MMCSS/NDIS aplica al tráfico no multimedia. Solo actúa mientras una tarea MMCSS está activa; no reduce el ping por sí solo. La página de MMCSS no lista el nombre del valor, así que se clasifica RC por el mecanismo, no como DF. Puede requerir reinicio. [MS-MMCSS] |
| 64 | `ntfs-last-access` | `NtfsDisableLastAccessUpdate=1` | RC | Reduce escrituras de metadatos de último acceso. Windows 10 1803+ ya lo gestiona; el efecto es de I/O, no de FPS, y puede afectar backups que dependen de esa marca. Requiere reinicio. [MS-FSUTIL] |
| 65 | `background-apps-policy` | HKLM `LetAppsRunInBackground=0` | RC | Política AppPrivacy documentada: deja el control de las apps UWP/Store al usuario. El valor 2 (Force Deny) bloqueaba sincronización, notificaciones o tareas en segundo plano; 0 restaura el comportamiento configurable de Windows. No afecta a apps Win32. Requiere admin. No es un tweak de FPS. [MS-APPPRIVACY] |
| 66 | `start-recommendations` | `Start_IrisRecommendations=0` | DF | Microsoft documenta esta preferencia de Inicio para tips, accesos directos y apps nuevas. Es privacidad/UI; no es rendimiento. |
| 67 | `widgets` | `TaskbarDa=0` | CU | Microsoft documenta el botón de Widgets de la barra de tareas. Oculta el botón; no desinstala Widgets. Es UI/UX, no rendimiento. |
| 68 | `taskbar-animations` | `TaskbarAnimations=0` | CU | Evita la animación de la barra de tareas; preferencia de UI/UX, no un boost. |
| 69 | `aero-shake` | `DisableAeroShake=1` | CU | Evita que agitar una ventana minimice las demás; preferencia de UI/UX, no un boost. |

### Privacidad y contenido

| # | Tweak | Valor | Veredicto | Evidencia / lectura |
| --- | --- | --- | --- | --- |
| 6 | `telemetry` | HKCU `AllowTelemetry=0` | SO | La política efectiva está en HKLM; esta copia no es la ruta documentada. [MS-TELEMETRY] |
| 7 | `error-reporting` | HKCU `Disabled=1` | SO | La política efectiva es HKLM; la copia HKCU es redundante. [MS-WER] |
| 8 | `remote-assistance` | HKCU `fAllowToGetHelp=0` | SO | La política de sistema es HKLM; la copia HKCU es redundante. |
| 9 | `advertising-id` | `Enabled=0` | DF | Desactiva el ID de publicidad; privacidad real, no rendimiento. |
| 10 | `feedback-requests` | `NumberOfSIUFInPeriod=0` | SD | Ajuste de feedback sin documentación oficial clara. |
| 11 | `suggested-apps` | `SilentInstalledAppsEnabled=0` | RC | Corta instalaciones sugeridas; el efecto depende de la versión y del contenido. |
| 12 | `preinstalled-apps` | `PreInstalledAppsEnabled=0` | RC | Sugerencias de apps preinstaladas; dependiente de edición/versión. |
| 13 | `start-suggestions` | `SystemPaneSuggestionsEnabled=0` | RC | Sugerencias del menú Inicio; UX/contenido, no FPS. |
| 14 | `tips-suggestions` | `SoftLandingEnabled=0` | RC | Consejos de Windows; UX/contenido. |
| 15 | `lock-screen-suggestions` | `RotatingLockScreenOverlayEnabled=0` | CU | Sugerencias en pantalla de bloqueo; cosmético. |
| 16 | `welcome-experience` | `ScoobeSystemSettingEnabled=0` | CU | Experiencia de bienvenida; cosmético. |
| 17 | `sync-provider-notifications` | `ShowSyncProviderNotifications=0` | CU | Anuncios de proveedores de sincronización; cosmético. |
| 33 | `tailored-experiences` | `TailoredExperiencesWithDiagnosticDataEnabled=0` | DF | Evita usar datos de diagnóstico para recomendaciones; privacidad documentada. [MS-EXPERIENCE] |
| 34 | `content-delivery` | `ContentDeliveryAllowed=0` | RC | Contenido/sugerencias; el efecto varía por versión. |
| 35 | `subscribed-content` | `SubscribedContentEnabled=0` | RC | Contenido suscrito/sugerencias; dependiente de versión. |
| 36 | `feature-management` | `FeatureManagementEnabled=0` | SD | Sin documentación oficial individual. |
| 37 | `oem-apps` | `OemPreInstalledAppsEnabled=0` | RC | Solo relevante en imágenes OEM; no en un PC ya configurado. |
| 38 | `preinstalled-ever` | `PreInstalledAppsEverEnabled=0` | SO | Valor legado; no hay efecto actual documentado. |
| 39 | `search-cloud-msa` | `IsMSACloudSearchEnabled=0` | DF | Privacidad de búsqueda en la nube con cuenta Microsoft. |
| 40 | `search-cloud-aad` | `IsAADCloudSearchEnabled=0` | DF | Privacidad de búsqueda en la nube con cuenta laboral. |
| 41 | `search-history` | `IsDeviceSearchHistoryEnabled=0` | DF | Historial de búsqueda local; privacidad. |
| 42 | `search-highlights` | `IsDynamicSearchBoxEnabled=0` | DF | Search highlights; ajuste de usuario, puede estar impuesto por política. |
| 43 | `app-launch-tracking` | `Start_TrackProgs=0` | DF | Evita que Windows rastree lanzamientos para Inicio/búsqueda; privacidad. |
| 44 | `language-access` | `HttpAcceptLanguageOptOut=1` | DF | Impide que los sitios accedan a la lista de idiomas; privacidad. |
| 45 | `input-collection` | `RestrictImplicitTextCollection=1` | DF | Restringe recolección implícita de texto; privacidad de teclado. |
| 46 | `contacts-harvest` | `HarvestContacts=0` | DF | Evita recolectar contactos para personalización; privacidad. |
| 47 | `settings-suggestions` | `SubscribedContent-338393Enabled=0` | SD | ID de contenido específico; sin doc oficial individual. |
| 48 | `welcome-tips` | `SubscribedContent-353694Enabled=0` | SD | ID de contenido específico; sin doc oficial individual. |
| 49 | `windows-tips` | `SubscribedContent-353696Enabled=0` | SD | ID de contenido específico; sin doc oficial individual. |
| 50 | `settings-tips` | `SubscribedContent-353698Enabled=0` | SD | ID de contenido específico; sin doc oficial individual. |
| 51 | `account-notifications` | `EnableAccountNotifications=0` | CU | Solo notificaciones de cuenta; UX. |
| 52 | `startup-app-notifications` | `Enabled=0` | CU | Solo notificaciones de apps de inicio; UX. |

### Políticas de sistema, actividad y updates

| # | Tweak | Valor | Veredicto | Evidencia / lectura |
| --- | --- | --- | --- | --- |
| 31 | `activity-history` | HKCU `PublishUserActivities=0` | SO | Timeline fue retirado en Windows 11; valor legado. [MS-DEPRECATED] |
| 32 | `activity-upload` | HKCU `UploadUserActivities=0` | SO | La sincronización de actividad se retiró; valor legado. [MS-DEPRECATED] |
| 53 | `telemetry-policy` | HKLM `AllowTelemetry=0` | RC | 0 solo Enterprise/Education/Server; en Home/Pro equivale a 1. [MS-TELEMETRY] |
| 54 | `activity-feed-policy` | HKLM `EnableActivityFeed=0` | SO | Timeline retirado en Windows 11; política legada. [MS-DEPRECATED] |
| 55 | `activity-publish-policy` | HKLM `PublishUserActivities=0` | SO | Timeline retirado en Windows 11; política legada. [MS-DEPRECATED] |
| 56 | `activity-upload-policy` | HKLM `UploadUserActivities=0` | SO | Timeline retirado en Windows 11; política legada. [MS-DEPRECATED] |
| 57 | `tailored-policy` | HKLM `DisableTailoredExperiencesWithDiagnosticData=1` | DF | Política documentada de privacidad. [MS-EXPERIENCE] |
| 58 | `consumer-features-policy` | HKLM `DisableWindowsConsumerFeatures=1` | DF | Política documentada; reduce sugerencias/experiencias de consumo, no FPS. [MS-EXPERIENCE] |
| 59 | `error-reporting-policy` | HKLM `Disabled=1` | DF | Política documentada de Windows Error Reporting. [MS-WER] |
| 60 | `remote-assistance-policy` | HKLM `fAllowToGetHelp=0` | DF | Política de sistema; desactiva la ayuda remota. |
| 61 | `wifi-sense-policy` | HKLM `AutoConnectAllowedOEM=0` | RC | Política documentada para Windows 10 1507 y posteriores; controla hotspots sugeridos/contactos, no rendimiento. [MS-WIFI] |
| 62 | `no-auto-restart` | HKLM `NoAutoRebootWithLoggedOnUsers=1` | RC | Documentado, pero requiere `AUOptions=4`; la app no lo configura. Parcial. [MS-RESTART] |
| 70 | `delivery-optimization` | HKLM `DODownloadMode=0` | RC | Política documentada: HTTP only, sin peering. Desactiva subidas P2P de Delivery Optimization, pero Windows Update sigue descargando por HTTP. Requiere admin y puede tardar en aplicarse; es privacidad/red, no FPS. [MS-DO] |

## Qué tiene evidencia real de rendimiento

Nada de esta lista garantiza más FPS. Lo que tiene un mecanismo documentado es:

- **MMCSS:** `SystemResponsiveness=10` y `Scheduling Category=High` para apps que usan MMCSS. `Priority=6` y `GPU Priority=8` no aportan en la combinación actual. [MS-MCSS]
- **Scheduling de CPU:** `Win32PrioritySeparation=38` cambia quanta 18/6; es real, pero no hay evidencia de FPS y Microsoft no recomienda ajustarlo a ciegas. [MS-QUANTUM]
- **Game Mode:** prioridad de recursos documentada; depende de la carga de fondo. [MS-GAMEMODE]
- **Game DVR/captura:** desactivar la captura ayuda solo si estaba activa. [MS-GAMEDVR-QA]
- **Windowed optimizations:** función real, condicionada a DX10/11 en ventana y a la app. El registro no está documentado; VRR solo aplica con una pantalla compatible.
- **Power Throttling off:** política real de energía, global y con coste térmico/energético; sin evidencia de FPS. [MS-POWER-QA]
- **Network throttling (MMCSS/NDIS):** `NetworkThrottlingIndex=0xFFFFFFFF` elimina el límite de paquetes/ms para tráfico no multimedia mientras una tarea MMCSS está activa. No reduce el ping por sí solo y depende de que el juego use MMCSS. La página de MMCSS no documenta el nombre del valor, por eso es RC y no DF. [MS-MMCSS]
- **NTFS last-access:** `NtfsDisableLastAccessUpdate=1` reduce escrituras de metadatos de último acceso. Microsoft ya lo gestiona desde Windows 10 1803; el efecto es de I/O, no de FPS, y puede afectar backups. [MS-FSUTIL]
- **UWP background apps:** `LetAppsRunInBackground=0` deja que el usuario decida qué apps UWP/Store pueden ejecutarse en segundo plano. No afecta a apps Win32. El valor 2 (Force Deny) se retiró porque rompía sincronización y notificaciones. [MS-APPPRIVACY]

## Qué es privacidad, no rendimiento

`advertising-id`, `start-recommendations`, `tailored-experiences`, `search-cloud-msa`, `search-cloud-aad`, `search-history`, `search-highlights`, `app-launch-tracking`, `language-access`, `input-collection`, `contacts-harvest`, `tailored-policy`, `consumer-features-policy`, `error-reporting-policy`, `remote-assistance-policy` y `delivery-optimization` reducen recolección, experiencias o subidas de red. Son ajustes legítimos de privacidad, pero no deben presentarse como “más FPS”.

## Qué es cosmético o UX

`visual-effects`, `transparency`, `lock-screen-suggestions`, `welcome-experience`, `sync-provider-notifications`, `game-bar-tips`, `widgets`, `startup-delay`, `menu-delay`, `account-notifications`, `startup-app-notifications`, `taskbar-animations` y `aero-shake` cambian la experiencia visual o de arranque. Son preferencias válidas, no optimizaciones de juego.

## Candidatos a limpiar del pase por defecto

Estos 11 valores ya no forman parte del pase por defecto desde 1.27.0 y no deberían volver a venderse como optimización en Windows 11:

1. `telemetry` (HKCU; duplicado)
2. `error-reporting` (HKCU; duplicado)
3. `remote-assistance` (HKCU; duplicado)
4. `games-priority` (ignorado con High)
5. `games-gpu-priority` (no usado)
6. `activity-history` (Timeline retirado)
7. `activity-upload` (Timeline retirado)
8. `preinstalled-ever` (legado)
9. `activity-feed-policy` (legado)
10. `activity-publish-policy` (legado)
11. `activity-upload-policy` (legado)

En 1.28.0 se retiró también `power-throttling`: la ruta usada por la app no era la documentada. En 1.30.0 se corrigió la clave y se añadió como control **Experimental** opt-in de Advanced, con backup y restore. No vuelve al pase ni se presenta como mejora de FPS; su clasificación histórica pasa de SO a RC.

En 1.29.0 se retiraron los seis SD restantes: `feedback-requests`, `feature-management`, `settings-suggestions`, `welcome-tips`, `windows-tips` y `settings-tips`. Siguen clasificados como SD en este histórico, pero ya no se aplican.

Además:

- **Mover a Advanced/experimental:** `win32-priority`. No es basura, pero no tiene evidencia suficiente para el pase principal. `power-throttling` ya está en Advanced como opt-in experimental; no debe volver al pase de un clic.
- **Reetiquetar:** todos los valores de privacidad como “Privacy”, no como “Performance”. Los de interfaz como “UI preferences”. Esto ya está implementado en la vista Audit de 1.26.0; no cambia el pase.
- **Corregir `telemetry-policy`:** usar 0 solo en Enterprise/Education; en Home/Pro usar 1 y explicar que Windows no permite apagarla del todo.
- **Corregir `no-auto-restart`:** o se configura `AUOptions=4` con backup, o se quita y se confía en Active Hours. La media solución actual no garantiza nada.
- **Mantener solo lo defendible:** `SystemResponsiveness=10` y `Scheduling Category=High`; quitar `Priority=6` y `GPU Priority=8`. Si se quiere que `Priority` tenga efecto, habría que usar Scheduling Category Medium, pero entonces se pierde la categoría High. La opción más honesta es High sin Priority.

## Limitaciones de esta auditoría

- Es documental, no una prueba A/B de FPS. No se midió input latency, frame time ni 1% lows.
- Algunos valores no tienen documentación individual de Microsoft; se marcan SD, no “funciona”.
- El comportamiento puede cambiar entre Windows 11 23H2, 24H2, 25H2 y 26H2.
- No se probaron los 70 valores en una VM limpia; la app ya tiene tests de aplicación/rollback, pero no de efecto real.
- La auditoría original de 1.23.0 no modificó el código. La retirada de los 11 valores se implementó en 1.27.0, la de `power-throttling` en 1.28.0, la de los seis SD en 1.29.0 y su vuelta como opt-in experimental con clave corregida en 1.30.0; la tabla de 70 se conserva como historial; los dos valores nuevos se añadieron en 1.31.0, la política de apps UWP en 1.32.0 y las recomendaciones de Inicio, Widgets y VRR en 1.34.0. La detección de Windows 10/11 y la política segura para portátiles llegaron en 1.35.0. En 1.36.0 el pase de Windows puede aplicarse con un juego abierto; limpieza, red/TCP, servicios y recorte de RAM quedan aplazados y el snapshot se captura igualmente. En 1.38.0 se añadieron las dos preferencias de UI y la política de Delivery Optimization, todas dentro del snapshot y del rollback.

## Adiciones 1.38.0 (9 valores)

| ID | Valor | Veredicto | Propósito | Lectura |
| --- | --- | --- | --- | --- |
| `recent-docs` | `Start_TrackDocs=0` | DF | Privacy | Documented Start/File Explorer recent-item preference; affects recommendations and Jump Lists, not performance. |
| `ink-collection` | `RestrictImplicitInkCollection=1` | DF | Privacy | Disables implicit ink collection for inking/typing personalization. |
| `online-speech` | `HasAccepted=0` | DF | Privacy | Microsoft documents this value for turning off online speech recognition. |
| `spotlight-policy` | `DisableWindowsSpotlightFeatures=1` | DF | Privacy | User Cloud Content policy that turns off Windows Spotlight features. |
| `cloud-content` | HKLM `DisableCloudOptimizedContent=1` | DF | Privacy | Documented Cloud Content policy; requires admin and falls back to local content. |
| `task-view-button` | `ShowTaskViewButton=0` | CU | UI/UX | Hides the Task View button; the feature remains available with Win+Tab. |
| `chat-taskbar` | `TaskbarMn=0` | CU | UI/UX | Hides the Windows 11 Chat taskbar button; skipped on Windows 10. |
| `taskbar-search-icon` | `SearchboxTaskbarMode=1` | CU | UI/UX | Shows only the search icon instead of the full search box. |
| `file-extensions` | `HideFileExt=0` | CU | UI/UX | Shows file name extensions in File Explorer for clearer file types. |

All nine are captured in the Windows rollback snapshot before they are applied. The five privacy values reduce collection or promoted content; the four UI values only change shell preferences. None is presented as an FPS or latency gain. Windows 10 receives 61 of the 70 active values because nine are Windows 11-only.

## Referencias

- [MS-MCSS] [Multimedia Class Scheduler Service](https://learn.microsoft.com/en-us/windows/win32/procthread/multimedia-class-scheduler-service) — `SystemResponsiveness`, `Priority`, `Scheduling Category`, `GPU Priority`.
- [MS-FSUTIL] [fsutil behavior](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-behavior) — `disablelastaccess` y la clave `NtfsDisableLastAccessUpdate`.
- [MS-APPPRIVACY] [Privacy Policy CSP — LetAppsRunInBackground](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-privacy) — valores 0/1/2 y ámbito UWP.
- [MS-POWERCFG] [powercfg command-line options](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) — `-duplicatescheme`, `/setactive` y `/delete`.
- [MS-QUANTUM] [Win32PrioritySeparation](https://learn.microsoft.com/en-us/previous-versions/cc976120(v=technet.10)) — valor 0x26 y quanta 18/6.
- [MS-TELEMETRY] [System Policy CSP — AllowTelemetry](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-system) — 0 solo Enterprise/Education/Server.
- [MS-RESTART] [Manage device restarts after updates](https://learn.microsoft.com/en-us/windows/deployment/update/waas-restart?tabs=registry) — `AUOptions=4` y `NoAutoRebootWithLoggedOnUsers`.
- [MS-DEPRECATED] [Deprecated features in the Windows client](https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features) — Timeline retirado en Windows 11.
- [MS-GAMEMODE] [Game Mode](https://learn.microsoft.com/en-us/previous-versions/windows/desktop/gamemode/game-mode-portal) — prioridad de recursos y dependencia de actividad de fondo.
- [MS-EXPERIENCE] [Experience Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-experience) — tailored experiences y consumer features.
- [MS-WER] [ErrorReporting Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-errorreporting) — `Disabled` en HKLM.
- [MS-WIFI] [Wifi Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-wifi) — `AutoConnectAllowedOEM`, aplicable a Windows 10 1507 y posteriores.
- [MS-DO] [Delivery Optimization reference](https://learn.microsoft.com/en-us/windows/deployment/do/waas-delivery-optimization-reference) — `DODownloadMode=0` desactiva el peering y mantiene la descarga HTTP.
- [MS-QOS] [Quality of Service](https://learn.microsoft.com/en-us/windows/win32/procthread/quality-of-service) — power throttling y QoS.
- [MS-POWER-QA] [Microsoft Q&A: Efficiency Mode](https://learn.microsoft.com/en-us/answers/questions/2224687/how-do-i-permanently-disable-efficiency-mode-that) — `PowerThrottlingOff` descrito como no oficial.
- [MS-GAMEDVR-QA] [Microsoft Q&A: Game DVR registry](https://learn.microsoft.com/en-us/answers/questions/3218609/windows-10-xbox-game-dvr-background-recording-pick) — `GameDVR_Enabled` y `AppCaptureEnabled`.
- [MS-WIN11SETTINGS] [Reference for Windows 11 settings](https://learn.microsoft.com/en-us/windows/apps/develop/settings/settings-windows-11) — `Start_IrisRecommendations`, `TaskbarDa`, Game Bar y Game Mode.
- [MS-VRR] [OS Variable Refresh Rate](https://devblogs.microsoft.com/directx/os-variable-refresh-rate/) — variable refresh rate en Windows.
- [MS-PRIVACY] [Windows Privacy Compliance Guide](https://learn.microsoft.com/en-us/windows/privacy/windows-privacy-compliance-guide) — controles de privacidad y datos de diagnóstico.
- [MS-SPEECH] [Speech, voice activation, inking, typing and privacy](https://support.microsoft.com/en-US/Windows/privacy/speech-voice-activation-inking-typing-and-privacy) — online speech recognition e inking/typing personalization.
- [MS-EXPERIENCE] [Experience Policy CSP](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-experience) — `DisableWindowsSpotlightFeatures` y `DisableCloudOptimizedContent`.

NO RESTRICTIONS
