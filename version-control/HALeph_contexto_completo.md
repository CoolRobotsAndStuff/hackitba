# HALeph — Contexto Completo del Proyecto
> Documento generado para continuar el desarrollo en una nueva sesión de Claude.
> Contiene TODO el contexto necesario: idea, decisiones, implementaciones, credenciales de estructura, archivos y tareas pendientes.

---

## 1. Qué es HALeph

**HALeph** es una app de escritorio (Electron) que funciona como overlay del sistema operativo — una barra lateral que se desliza desde la derecha de la pantalla, invocable con `Ctrl+Shift+Space` desde cualquier aplicación. Permite al usuario reportar problemas de gestión de proyectos en lenguaje natural ("Juan se atrasó 2 días en T-14, el deadline es el viernes"), y el sistema automáticamente razona, propone un plan de reorganización y ejecuta los cambios reales en Google Calendar y Jira — sin que el usuario tenga que abrir ninguna de esas apps.

### Nombre
- **HAL** → HAL 9000 (2001: A Space Odyssey) — la IA que ejecuta acciones autónomamente
- **Aleph** → El Aleph de Borges — el punto desde el que se ven todos los puntos simultáneamente; metáfora de la app que conecta y ve todos los sistemas a la vez

### Contexto del hackathon
- **Evento:** HackITBA 2026
- **Duración:** 36 horas
- **Consigna:** "Soluciones disruptivas que utilicen inteligencia artificial para optimizar procesos, aumentar la productividad y crear sistemas autónomos con impacto tangible en costos y eficiencia."
- **Equipo:** 4 personas
- **Nicho elegido para la demo:** managers y equipos de ingeniería de software

---

## 2. Arquitectura del sistema

```
Usuario
  ↓ escribe prompt en lenguaje natural
HALeph (Electron overlay)
  ↓ POST /report-delay
Backend Python — hackitba.alejandro.ar
  ↓ llama a OpenAI con function calling
AI Engine (GPT-4o-mini + DAG de dependencias)
  ↓ devuelve plan JSON con lista de acciones
Backend
  ↓ POST /execute-plan → itera acciones
  ↓ llama a cada webhook de n8n según el tipo de acción
n8n Cloud (iandib.app.n8n.cloud)
  ↓ ejecuta las acciones reales
Google Calendar API + Jira REST API
  ↓ cambios aplicados en las apps reales
Backend recibe confirmación
  ↓
HALeph muestra resultados en el feed
```

### Bidireccionalidad (implementada pero pendiente de activar)
```
Jira/Calendar → n8n trigger → POST hackitba.alejandro.ar/incoming-event
                                        ↓
                              backend guarda en cola
                                        ↓
HALeph polling cada 15s → GET hackitba.alejandro.ar/pending-events → feed
```

---

## 3. Stack tecnológico

| Capa | Tecnología |
|---|---|
| Frontend/Desktop | Electron 28, HTML, CSS, JS vanilla |
| Backend | Python + Flask (deployado en hackitba.alejandro.ar) |
| AI Engine | OpenAI API (GPT-4o-mini, function calling) |
| Automatización | n8n Cloud (iandib.app.n8n.cloud) |
| Calendar | Google Calendar API (via n8n) |
| Gestión de tareas | Jira Software Cloud (via n8n) |
| Notificaciones | Slack Incoming Webhooks (via n8n) |
| Persistencia local | electron-store v7 |

---

## 4. División del equipo

| Persona | Rol | Responsabilidad |
|---|---|---|
| P1 | AI Engine | Motor de dependencias, DAG, OpenAI function calling, prompt engineering |
| P2 (iandib) | n8n + flujos + HALeph front | Todos los workflows de n8n, app Electron, coordinación de integración |
| P3 | Backend / orquestador | FastAPI/Flask en hackitba.alejandro.ar, endpoints, lógica de orquestación |
| P4 | CLI + demo + pitch | Script de demo, slides, modelo de negocio |

---

## 5. Estructura de archivos de HALeph

```
~/Documentos/HACKITBA/hackitba-overlay/
├── package.json
├── src/
│   ├── main.js          ← proceso principal de Electron
│   ├── preload.js       ← puente seguro entre Electron y HTML
│   ├── overlay.html     ← UI del sidebar (incluye toda la lógica JS)
│   ├── overlay.css      ← estilos del sidebar
│   └── settings.html    ← pantalla de configuración (URL backend, Jira, equipo)
```

```
~/Documentos/HACKITBA/hackitba-mock/
└── mock_server.py       ← servidor Flask falso para testear sin backend real
```

### Comando para correr HALeph (Linux — siempre con esto)
```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox && sudo chmod 4755 node_modules/electron/dist/chrome-sandbox && npm start
```
Ejecutar desde `~/Documentos/HACKITBA/hackitba-overlay/`

### Comando para correr el mock
```bash
cd ~/Documentos/HACKITBA/hackitba-mock && python3 mock_server.py
```

---

## 6. Diseño visual de HALeph

### Estética
- Inspiración: **Interstellar 5th Dimension** — oscuro, cálido, ámbar/cobre
- Tipografía: monospace (`SF Mono`, `Fira Code`, `JetBrains Mono`)
- Paleta principal:
  - Background: `rgba(13, 10, 7, 0.96)` — casi negro con tono marrón
  - Ámbar: `#C4956A`, `#E8B87A`
  - Cobre: `#B87333`
  - Texto: `#F5E6D3` — blanco cálido
  - Success: `#7AB87A`
  - Error: `#C45C5C`

### Logo animado
- Canvas 64x64 renderizado con `requestAnimationFrame`
- Fusión visual de HAL 9000 (ojo rojo con anillos) + Aleph (punto de luz blanca central)
- Tres estados: `idle` (quieto), `typing` (partículas aceleran levemente), `thinking` (máxima intensidad, streaks geométricos)
- El color del núcleo transiciona de rojo (idle) a blanco (thinking)

### Comportamiento del overlay
- Barra lateral derecha, ocupa 55% de la altura de la pantalla, pegada al borde inferior derecho
- `alwaysOnTop: true` — flota sobre todas las apps
- `transparent: true` + `frame: false` — sin bordes de ventana del OS
- Se cierra al hacer click fuera (`blur`)
- Atajo global: `Ctrl+Shift+Space`
- Accesible desde el system tray

---

## 7. Flujo de la UI en detalle

1. Usuario abre HALeph con `Ctrl+Shift+Space`
2. El sidebar se desliza desde la derecha con animación CSS
3. El feed muestra el mensaje de bienvenida
4. Usuario escribe en el textarea (logo cambia a estado `typing`)
5. Usuario presiona Enter o "Enviar"
6. Logo cambia a `thinking`, aparece "Analizando dependencias..." con dots animados
7. HALeph hace `POST /report-delay` al backend con el prompt
8. Backend devuelve el plan (summary + lista de acciones)
9. El feed muestra el summary y cada acción propuesta
10. Aparece la barra amarilla de confirmación: "¿Ejecutar N cambios?"
11. Usuario hace click en "Ejecutar plan"
12. HALeph hace `POST /execute-plan` con las acciones
13. El feed muestra cada resultado (verde = éxito, rojo = error)
14. Logo vuelve a `idle`

**Polling bidireccional (implementado, pendiente activar):**
- Cada 15 segundos, HALeph hace `GET /pending-events`
- Si hay eventos, los muestra en el feed automáticamente
- El backend vacía la cola al responder (para no mostrar duplicados)

---

## 8. JSON schemas — contratos entre módulos

### POST /report-delay (HALeph → Backend)
```json
{
  "prompt": "Juan se atrasó 2 días en T-14, el deadline es el viernes"
}
```

### Respuesta de /report-delay (Backend → HALeph)
```json
{
  "summary": "Reasignar T-14 a Pedro y comprimir T-15 para cumplir el deadline del viernes",
  "actions": [
    {
      "type": "update_calendar_event",
      "target_id": "7jg2lhrn70nusum2oipv23q78m",
      "params": {
        "new_start": "2025-06-19T10:00:00",
        "new_end": "2025-06-19T11:00:00"
      }
    },
    {
      "type": "update_jira_issue",
      "target_id": "KAN-4",
      "params": {
        "new_assignee": "712020:dab6a190-e38c-4fc2-b30d-06ca52ddcea2",
        "new_due_date": "2025-06-19"
      }
    }
  ]
}
```

### POST /execute-plan (HALeph → Backend)
```json
{
  "actions": [ /* misma estructura que actions de arriba */ ]
}
```

### Respuesta de /execute-plan (Backend → HALeph)
```json
{
  "results": [
    { "success": true, "message": "✓ Update Calendar Event — 7jg2lhrn70nusum2oipv23q78m" },
    { "success": false, "message": "Error al actualizar KAN-4" }
  ]
}
```

### POST /incoming-event (n8n → Backend, para bidireccionalidad)
```json
{
  "source": "jira",
  "event_type": "issue_updated",
  "summary": "T-14 Implementar auth service — In Progress",
  "details": {
    "issue_key": "KAN-4",
    "status": "In Progress",
    "assignee": "Pedro Demo",
    "updated": "2025-06-19T10:00:00"
  }
}
```

### GET /pending-events (HALeph → Backend, polling)
```json
{
  "events": [
    {
      "source": "calendar",
      "event_type": "modified",
      "summary": "Sprint review — 2025-07-01T10:00:00",
      "details": {
        "event_id": "7jg2lhrn70nusum2oipv23q78m",
        "title": "Sprint review",
        "start": "2025-07-01T10:00:00",
        "end": "2025-07-01T11:00:00",
        "status": "confirmed"
      }
    }
  ]
}
```

**Importante:** `/pending-events` debe vaciar la cola al responder.

---

## 9. Tipos de acciones disponibles

El campo `type` en el plan puede ser cualquiera de estos:

| type | Qué hace |
|---|---|
| `update_calendar_event` | Mueve un evento existente a nueva fecha/hora |
| `create_calendar_event` | Crea un evento nuevo |
| `update_jira_issue` | Reasigna un issue a otro usuario |
| `update_jira_status` | Cambia el estado de un issue |
| `update_jira_duedate` | Cambia la fecha límite de un issue |
| `notify_slack` | Manda un mensaje al canal del equipo |

---

## 10. Workflows de n8n — todos los disponibles

**Instancia:** `iandib.app.n8n.cloud`

### Workflows de ejecución (reciben instrucciones del backend)

| Workflow | URL del webhook | Payload esperado |
|---|---|---|
| update-calendar-event | `POST /webhook/update-calendar-event` | `{ event_id, new_start, new_end }` |
| create-calendar-event | `POST /webhook/create-calendar-event` | `{ title, start, end, attendees[] }` |
| update-jira-issue | `POST /webhook/update-jira-issue` | `{ issue_key, new_assignee (accountId) }` |
| update-jira-status | `POST /webhook/update-jira-status` | `{ issue_key, transition_id }` |
| update-jira-duedate | `POST /webhook/update-jira-duedate` | `{ issue_key, due_date }` |
| notify-slack | `POST /webhook/notify-slack` | `{ message }` |

**Nota importante:** todos los payloads llegan anidados en `$json.body` dentro de n8n. Las expresiones en los nodos usan `{{ $json.body.campo }}`.

**Nota sobre Jira assignee:** el campo `new_assignee` debe ser un **accountId de Atlassian**, NO un email. El backend (P1) debe tener un mapeo de personas a accountIds.

### IDs de transición de Jira (proyecto KAN)
| Estado | transition_id |
|---|---|
| To Do | 11 |
| In Progress | 21 |
| In Review | 31 |
| Done | 41 |

### Workflows de trigger (detectan cambios y avisan al backend)
Creados pero **pendientes de activar** hasta que P3 tenga los endpoints `/incoming-event` y `/pending-events` listos:

| Workflow | Trigger | Qué detecta |
|---|---|---|
| jira-changes-trigger | Jira Software Trigger | Issue Updated, Issue Created |
| calendar-changes-trigger | Google Calendar Trigger | Event Created or Updated (polling 1 min) |

Ambos workflows hacen `POST https://hackitba.alejandro.ar/incoming-event` con el formato del schema de arriba.

---

## 11. Credenciales y cuentas de demo

### Google
- **Cuenta demo:** `hackitba.demo@gmail.com`
- **Credencial en n8n:** Google Calendar OAuth2 (conectada via Sign in with Google de n8n Cloud, sin Client ID propio)
- **Proyecto en Google Cloud Console:** "n8n hackitba" (creado pero no necesario — n8n usa sus propias credenciales OAuth)

### Jira
- **Instancia:** `hackitba-demo.atlassian.net`
- **Proyecto:** KAN (Kanban)
- **Issues de demo:** KAN-1 (Implementar auth service), KAN-2 (Tests de auth), KAN-3 (Deploy staging), KAN-4 (existe, usar para tests)
- **Credencial en n8n:** Jira Software Cloud con email Atlassian + API token
- **Account IDs relevantes:**
  - Usuario principal demo: `712020:dab6a190-e38c-4fc2-b30d-06ca52ddcea2`
  - (agregar más miembros del equipo aquí cuando estén disponibles)

### Slack
- **Workspace:** HackITBA Demo
- **Canal:** `#all-hackitba-demo`
- **Incoming Webhook URL:** `<REDACTED — stored outside the repo>`
  - ⚠️ Esta URL es sensible — no compartir públicamente

### Backend
- **URL pública:** `https://hackitba.alejandro.ar`
- **Desarrollado por:** P3 (Alejandro)
- **Framework:** Python + Flask

---

## 12. Datos de demo en Google Calendar

Eventos creados en el calendario de `hackitba.demo@gmail.com`:
- "Sprint review - T-14 Auth service" — event_id: `7jg2lhrn70nusum2oipv23q78m`
- "Test nuevo evento" (creado durante tests) — event_id: `i6altq256svn08ged9ogr8nbi8`

**Para la demo:** al ejecutar un plan, el evento "Sprint review" se mueve de fecha. Esto se verifica abriendo Google Calendar en paralelo durante la presentación.

---

## 13. El differentiator clave para el pitch

Zapier, Make y n8n solos conectan eventos simples: "si pasa X, hacer Y". HALeph agrega **razonamiento de IA sobre dependencias y restricciones de tiempo**. 

Ninguna plataforma iPaaS puede responder: "Tenés que terminar este sprint en 3 días, hay 3 tareas bloqueadas, 2 personas disponibles y una se enfermó — ¿cómo reorganizo todo?"

**El argumento ante jueces que digan "es Zapier con GPT":**
> "N8n son las manos. HALeph es el cerebro. N8n puede mover un evento si vos le decís exactamente a dónde. HALeph puede tomar el hecho de que Juan se enfermó, razonar sobre las dependencias, el deadline del viernes, los recursos disponibles, y decidir qué mover y a dónde. Eso no lo hace ningún iPaaS."

---

## 14. Modelo de negocio (para el pitch)

- **Modelo:** SaaS por créditos (cada ejecución de un plan consume créditos)
- **Segmento:** equipos de software de 5-50 personas
- **Escalabilidad del pitch:** "hoy conectamos Calendar + Jira para devs; la misma arquitectura conecta cualquier combinación de apps para cualquier industria"
- **Diferencial de pricing vs competencia:** no cobramos por integración sino por inteligencia — las ejecuciones simples son baratas, los planes complejos con múltiples dependencias cuestan más créditos

---

## 15. Análisis de rúbrica y puntaje estimado

| Criterio | Máximo | Estimado con mejoras |
|---|---|---|
| Problemática | 5 | 5 (con datos duros de pérdida de tiempo) |
| Relación con temática | 3 | 3 |
| Innovación | 5 | 4 |
| Impacto y alcance | 5 | 4 |
| Monetizable | 5 | 4 (modelo por créditos) |
| Facilidad de ejecución | 3 | 3 (settings page con API keys) |
| Interfaz de usuario | 8 | 5-6 (overlay Electron) |
| Calidad del MVP | 10 | 7 |
| Video | 3 | 2 |
| **Total** | **47** | **~37** |

---

## 16. Tareas pendientes (al momento de generar este documento)

### P2 (iandib) — pendientes
- [ ] Activar los workflows de trigger en n8n cuando P3 confirme que `/incoming-event` y `/pending-events` están listos
- [ ] Testear bidireccionalidad: modificar un issue en Jira manualmente y verificar que aparece en el feed de HALeph
- [ ] Agregar historial persistente al feed (electron-store — las acciones no se pierden al cerrar el overlay)
- [ ] Testear el flujo completo end-to-end con el backend real (cambiar URL en Configuración de `localhost:8000` a `hackitba.alejandro.ar`)
- [ ] Verificar que los `target_id` que devuelve P3 coinciden con los IDs reales de Calendar y Jira

### P3 — pendientes críticos
- [ ] Implementar `POST /incoming-event` (recibe eventos de n8n, guarda en cola)
- [ ] Implementar `GET /pending-events` (devuelve y vacía la cola)
- [ ] Implementar `POST /report-delay` con OpenAI function calling
- [ ] Implementar `POST /execute-plan` que itera acciones y llama a los webhooks de n8n
- [ ] El campo `new_assignee` en las acciones de Jira debe ser accountId, no email
- [ ] Mapeo interno de personas a accountIds de Atlassian

### P1 — pendientes
- [ ] DAG de dependencias entre tareas
- [ ] Prompt engineering para el scheduling engine
- [ ] Lógica de propagación en cadena (si T-14 se atrasa, recalcular T-15 y T-16)
- [ ] Output del engine: lista de acciones en el formato JSON acordado

### P4 — pendientes
- [ ] Script de demo narrativo (qué dice cada persona durante la presentación)
- [ ] 3 slides: problema / solución diferencial / demo
- [ ] Datos duros para argumentar la problemática
- [ ] Ensayar el flujo completo en < 4 minutos

---

## 17. Escenario de demo (el caso concreto a mostrar)

**Setup previo (antes de entrar al escenario):**
- Jira: KAN-1 asignado a Juan, status In Progress, due date viernes
- Calendar: evento "Sprint review - T-14 Auth service" el jueves

**Durante la demo:**
1. Abrir HALeph con `Ctrl+Shift+Space` — el overlay aparece con animación
2. Escribir: "Juan se enfermó y no va a poder terminar T-14, que tenía para el jueves. El deadline del viernes no se puede mover."
3. HALeph muestra el logo en estado thinking, analizando...
4. Aparece el plan: reasignar T-14 a Pedro, mover el evento de Calendar
5. El presentador señala explícitamente: "Esto es lo que Zapier no puede hacer — razonó sobre el deadline, los recursos disponibles y las dependencias"
6. Click en "Ejecutar plan"
7. En paralelo, abrir Jira y Calendar en otra pantalla — los cambios aparecen en tiempo real
8. El feed muestra los checkmarks verdes
9. Si la bidireccionalidad está activa: modificar otro issue manualmente en Jira, y en 15 segundos aparece la notificación en HALeph sin que nadie haga nada

---

## 18. Notas técnicas importantes

- **electron-store v7** — usar esta versión específica. La v8+ es ESM y no funciona con `require()` en Electron 28.
- **Sandbox de Linux:** siempre correr el comando de chown/chmod antes de `npm start`. Se resetea con cada `npm install`.
- **OAuth de Google en n8n Cloud:** no necesita Client ID propio — n8n Cloud tiene su propia OAuth app registrada. Solo hacer click en "Sign in with Google".
- **Jira assignee:** el nodo de Jira en n8n requiere accountId, no email. La búsqueda dinámica por email es compleja; para la demo el mapeo está en el backend de P1.
- **Due date en Jira:** el nodo nativo de Jira en n8n no expone el campo duedate correctamente. Se resuelve con un nodo HTTP Request que hace un PUT directo a la REST API de Jira.
- **Payloads en n8n:** todos los campos del body llegan como `$json.body.campo`, no `$json.campo`. Esto es porque n8n envuelve el payload del webhook en un objeto `body`.
- **Slack Incoming Webhooks:** no necesitan OAuth. Solo una URL. El nodo HTTP Request con Body `{ text: mensaje }` es suficiente.
- **La terminal debe quedar abierta** mientras corre HALeph en Linux (problema de proceso hijo). Para la demo, minimizar la terminal, no cerrarla.
