# HALeph v3 — Investigación de Nuevas Direcciones

> Documento de investigación y diseño para el desarrollo futuro de HALeph.
> Complementa `HALeph-v2-contexto.md` y `HALeph_contexto_completo.md`.
> Al final: plan de implementación progresivo para trabajar con Claude.

---

## 1. Alternativas al Paradigma Chatbot

### El problema con el chatbot

La interfaz de chatbot —cuadro de texto, respuesta en lenguaje natural, historial de conversación— proyecta una identidad de "asistente que habla". Esto choca con el objetivo de HALeph: un agente que *actúa*, no que *conversa*. El chatbot implica un modelo de interacción simétrico (pregunta/respuesta) cuando lo que se busca es asimétrico: el usuario declara un estado del mundo, el sistema responde con acciones.

### Alternativas viables (sin perder la estructura interna)

**A. Input declarativo de estado**
En lugar de un chat, una única área de texto con placeholder: *"Describí qué cambió en el proyecto."* El usuario escribe hechos ("T-14 se atrasó 2 días", "María se fue de licencia"), no le habla a un bot. El sistema responde con un plan de acciones, no con una respuesta de texto. Esta distinción es semántica pero tiene impacto en el diseño: no hay historial de "conversación", no hay saludo, no hay "¿en qué puedo ayudarte?". Hay una cola de eventos reportados y una cola de planes ejecutados. 

**B. Formulario de reporte estructurado**
El usuario no escribe en lenguaje libre sino que completa campos: *¿Qué tarea? → ¿Cuánto se atrasó? → ¿Deadline inamovible? → ¿Recursos disponibles?* La IA opera sobre datos estructurados, no sobre lenguaje natural. Ventaja: elimina la ambigüedad de parsing; desventaja: más fricción para el usuario. Recomendado como alternativa secundaria o para casos con alto volumen de reportes repetitivos.

**C. Feed de actividad + trigger manual o automático**
La UI principal no es un input, es un feed: una lista de eventos del proyecto (cambios detectados en Jira, Calendar, etc.) y los planes que HALeph ejecutó. El usuario puede triggerear una re-planificación desde un botón ("Re-optimizar sprint") sin escribir nada. El input de lenguaje natural existe pero es secundario, para casos edge que el sistema no detectó automáticamente. Esta es la dirección más coherente con la arquitectura de la sección 5 del v2-contexto.

**D. Comandos con sintaxis mínima (no chatbot, no formulario)**
Un input type que acepta sintaxis telegráfica: `T14 +2d`, `@maria OUT 3d`, `deadline viernes`. El LLM parsea los comandos pero el usuario aprende un vocabulario mínimo, no habla en lenguaje natural. Reduce el costo de inferencia y hace el sistema más predecible. Viable para usuarios técnicos (el nicho actual es ingenieros de software).

**Recomendación:** Combinar C (feed como UI principal) con A (input declarativo) como mecanismo de reporte manual. La interacción principal del usuario es *leer* el feed y *confirmar* planes, no *hablar* con la IA.

---

## 2. System Tray en lugar de Overlay

### Por qué tiene más sentido que el overlay actual

El overlay (`alwaysOnTop: true`, `transparent: true`) tiene el problema que se demostró en el hackathon: depende del entorno gráfico del OS, falla en entornos con sandbox de seguridad, y requiere configuración manual de permisos en Linux. El system tray resuelve esto nativamente: es el mecanismo oficial de Electron para apps que corren en background.

### Implementación en Electron

La API `Tray` de Electron crea un ícono en la barra de herramientas (Windows: notification area; macOS: menu bar; Linux: depende del entorno). El ícono puede tener:
- **Click izquierdo:** abre la ventana principal de HALeph
- **Click derecho:** menú contextual con acciones rápidas (Re-optimizar, Ver feed, Configuración)
- **Notificaciones nativas del OS** (`new Notification()` en Electron) para alertas de productividad o planes ejecutados

```javascript
// main.js — patrón básico de system tray
const { app, Tray, Menu, BrowserWindow, Notification } = require('electron')
let tray, mainWindow

app.whenReady().then(() => {
  tray = new Tray('/path/to/haleph-icon.png')
  
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Abrir HALeph', click: () => mainWindow.show() },
    { label: 'Re-optimizar sprint', click: () => triggerReoptimize() },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() }
  ])
  
  tray.setToolTip('HALeph')
  tray.setContextMenu(contextMenu)
  tray.on('click', () => mainWindow.show())
})

// Prevenir que la app cierre al cerrar la ventana
app.on('window-all-closed', () => {
  // No llamar app.quit() — HALeph sigue corriendo en el tray
})
```

El ícono puede cambiar de estado para comunicar información sin que el usuario abra la ventana: ícono normal (idle), ícono con badge de número (N planes pendientes de confirmar), ícono con color de alerta (productividad baja detectada).

### Comportamiento recomendado

- HALeph arranca minimizado al tray (sin ventana visible) — el usuario lo abre cuando lo necesita
- Las alertas de productividad y los planes auto-ejecutados aparecen como notificaciones nativas del OS
- La ventana principal (cuando se abre) es la UI completa: feed de eventos, confirmación de planes, configuración
- Mantener la opción de overlay como modo alternativo para usuarios que lo prefieran (configurable en settings)

---

## 3. Pomodoro + Monitor de Productividad

### 3.1 Integración del Pomodoro

El pomodoro que existía como web page en Vercel vinculado a Notion se incorpora a HALeph como módulo interno. Esto unifica dos herramientas que comparten el mismo objetivo (gestión del tiempo y tareas) y permite que el registro del pomodoro alimente el perfil de productividad del usuario.

**Comportamiento sin conectores (modo local):**
- Pomodoro estándar (25 min trabajo / 5 min descanso / 15 min descanso largo)
- El usuario puede asociar cada sesión a una tarea (opcional)
- El registro se guarda en SQLite local
- Duración configurable de intervalos

**Con el conector de Notion activo (via capability file):**
El archivo `capabilities/notion_pomodoro_sync.py` (generado manual o automáticamente) define el comportamiento adicional: al completar una sesión de pomodoro asociada a una tarea, sincroniza el tiempo trabajado en la database de Notion correspondiente. Este es el ejemplo exacto del sistema de capacidades descrito en el v2-contexto: la funcionalidad base no depende de Notion, pero se puede extender con un archivo de configuración.

```python
# capabilities/notion_pomodoro_sync.py
class NotionPomodoroSync(Capability):
    name = "notion_pomodoro_sync"
    required_connectors = ["notion"]

    def get_context_prompt(self) -> str:
        return """
        When a Pomodoro session completes for a task:
        1. Find the matching page in the Notion database by task name
        2. Add the session duration to the "Time Spent" property
        3. If the task is marked as completed, update its status in Notion to "Done"
        """
```

### 3.2 Monitor de Productividad via ActivityWatch

ActivityWatch es una aplicación open-source, privacy-first y cross-platform que registra automáticamente el tiempo activo, aplicaciones usadas y títulos de ventanas. Corre en el sistema tray del usuario y expone sus datos via REST API local en `http://localhost:5600/api`. No requiere internet ni envía datos a servidores externos: todo queda local.

HALeph puede consumir esta API para obtener datos de actividad sin tener que implementar el tracking desde cero:

```python
# connectors/activitywatch.py
import requests
from datetime import datetime, timedelta

class ActivityWatchConnector(Connector):
    name = "activitywatch"
    display_name = "ActivityWatch (monitor local)"
    auth_fields = []  # no requiere credenciales, es local

    def get_activity_summary(self, since_hours: int = 8) -> dict:
        """Devuelve resumen de actividad de las últimas N horas."""
        end = datetime.now()
        start = end - timedelta(hours=since_hours)
        
        # GET eventos del bucket de ventanas activas
        resp = requests.get(
            "http://localhost:5600/api/0/buckets/",
        )
        buckets = resp.json()
        window_bucket = next(
            (b for b in buckets if "window" in b.lower()), None
        )
        if not window_bucket:
            return {}
            
        events = requests.get(
            f"http://localhost:5600/api/0/buckets/{window_bucket}/events",
            params={"start": start.isoformat(), "end": end.isoformat(), "limit": 5000}
        ).json()
        
        # Agrupar por aplicación
        by_app = {}
        for event in events:
            app = event["data"].get("app", "unknown")
            duration = event["duration"]
            by_app[app] = by_app.get(app, 0) + duration
        
        return by_app
```

ActivityWatch es opcional: si no está instalado, HALeph funciona sin monitoreo de actividad y solo usa los datos del pomodoro.

### 3.3 Productividad Objetivo y Alertas con Carga Progresiva (Atomic Habits)

El principio de *Atomic Habits* de James Clear relevante aquí es la **carga progresiva**: primero se forma el hábito (un pomodoro por día, sin importar cuánto), y una vez formado, se incrementa la intensidad gradualmente. La trampa de la mayoría de las apps de productividad es empezar con metas altas que generan abandono.

**Implementación en HALeph:**

```
Fase 1 (semanas 1-2): "Objetivo: completar 1 pomodoro por día."
  → HALeph solo avisa si el usuario no hizo ninguno.
Fase 2 (semanas 3-4): objetivo automáticamente sube a 2 pomodoros/día.
Fase 3+: el usuario define el ritmo, HALeph ajusta basado en datos históricos.
```

La "productividad objetivo" no es solo "X horas trabajadas" sino un índice compuesto:
- Sesiones de pomodoro completadas vs. objetivo del día
- Tiempo en aplicaciones de trabajo vs. entretenimiento (via ActivityWatch)
- Tareas completadas vs. tareas con deadline próximo (via Jira/Calendar)

Las **alertas de productividad** se disparan como notificaciones nativas del OS y aparecen en el feed del tray. La intensidad aumenta con la urgencia: una tarea con deadline en 3 días genera una alerta suave; en 1 día, una alerta prominente. El sistema nunca deshabilita las alertas aunque el usuario las ignore: aumenta la frecuencia gradualmente hasta que el deadline pasa o la tarea se completa.

**Datos de productividad:** se guardan en SQLite local (ver sección 5). No se comparten con ningún servicio externo.

---

## 4. Sign-In por Usuario (Quitar Hardcoding)

### El problema actual

Las credenciales actuales de Google Calendar, Jira y Slack están hardcodeadas en el backend. Esto hace que la app solo funcione para el equipo del hackathon, no para otros usuarios.

### Solución: OAuth via deep link en Electron

El patrón correcto para OAuth en Electron es redirigir al browser externo del usuario (no a un BrowserWindow de Electron, que Google ya no acepta) y recibir el token via un custom URL protocol registrado por la app:

```javascript
// main.js
const { protocol } = require('electron')

// Registrar el protocolo custom: haleph://
app.setAsDefaultProtocolClient('haleph')

// Recibir el token cuando Google redirige a haleph://oauth/callback?code=...
app.on('open-url', (event, url) => {
  const token = extractTokenFromUrl(url)
  mainWindow.webContents.send('oauth-token-received', token)
})
```

El flujo para el usuario:
1. Abre HALeph → pantalla de bienvenida con botones "Conectar Google Calendar", "Conectar Jira", etc.
2. Hace click → se abre su browser con la pantalla de OAuth del servicio
3. Aprueba → el browser redirige a `haleph://oauth/callback?code=...`
4. HALeph recibe el token y lo guarda en electron-store (encriptado en disco local)
5. Las siguientes aperturas usan el token guardado (refresh automático)

**Sin cuentas vinculadas:** El pomodoro y el monitor de productividad funcionan en modo local sin ningún sign-in. El usuario puede usar HALeph para gestión de tiempo personal sin conectar ningún servicio externo.

### Migración de las credenciales hardcodeadas

El backend de Flask debe cambiar: en lugar de tener las API keys fijas, el frontend Electron envía el token del usuario en cada request al backend. El backend nunca almacena credenciales permanentes; las recibe por sesión.

---

## 5. Almacenamiento Local de Productividad

Todos los datos de productividad (sesiones de pomodoro, actividad de apps, planes ejecutados por HALeph, historial de tareas completadas) se guardan localmente en **SQLite** en el directorio de datos del usuario:

- Windows: `%APPDATA%/HALeph/data.db`
- macOS: `~/Library/Application Support/HALeph/data.db`
- Linux: `~/.config/HALeph/data.db`

Electron expone `app.getPath('userData')` para obtener este directorio de forma cross-platform.

```python
# backend — schema SQLite para productividad
CREATE TABLE pomodoro_sessions (
  id INTEGER PRIMARY KEY,
  started_at TIMESTAMP,
  completed_at TIMESTAMP,
  duration_minutes INTEGER,
  task_id TEXT,           -- ID de tarea en Jira/Notion/etc, opcional
  task_name TEXT,
  completed BOOLEAN
);

CREATE TABLE activity_snapshots (
  id INTEGER PRIMARY KEY,
  recorded_at TIMESTAMP,
  app_name TEXT,
  window_title TEXT,
  duration_seconds INTEGER,
  category TEXT           -- 'development', 'browser', 'entertainment', etc.
);

CREATE TABLE productivity_scores (
  id INTEGER PRIMARY KEY,
  date DATE UNIQUE,
  pomodoros_completed INTEGER,
  pomodoros_target INTEGER,
  work_time_minutes INTEGER,
  distraction_time_minutes INTEGER,
  score FLOAT             -- 0.0 a 1.0
);
```

El backend de Flask accede a este archivo SQLite. En la futura versión con Electron y backend integrado, se puede mover todo a `better-sqlite3` desde Node.js directamente, eliminando la dependencia del servidor Flask.

---

## 6. Planeamiento Estratégico: PERT, CPM y EVM

### Qué son y por qué son relevantes para HALeph

**CPM (Critical Path Method):** identifica la secuencia de tareas más larga de un proyecto (el "camino crítico") — las tareas que, si se atrasan, atrasan todo el proyecto. Las tareas fuera del camino crítico tienen "holgura" (pueden atrasarse sin impacto). HALeph ya tiene un DAG de dependencias (sección 1 del v2-contexto); CPM es la formalización matemática de lo que ese DAG ya hace. La integración de AI con CPM puede mejorar la estimación de duraciones en un 18-28% según meta-análisis de 39 estudios (2019-2025).

**PERT (Program Evaluation and Review Technique):** extiende CPM agregando incertidumbre. En lugar de una duración fija por tarea, usa tres estimaciones: optimista (O), más probable (M), y pesimista (P). La duración esperada se calcula como:

\[ E = \frac{O + 4M + P}{6} \]

La varianza de cada tarea es:

\[ \sigma^2 = \left(\frac{P - O}{6}\right)^2 \]

Esto permite calcular la probabilidad de completar el proyecto antes de una fecha límite. Para HALeph, PERT significa que cuando el usuario reporta un atraso, el sistema puede decir "la probabilidad de cumplir el deadline del viernes bajó de 85% a 40%" en lugar de solo mover fechas mecánicamente.

**EVM (Earned Value Management):** combina scope, schedule y budget en un solo índice. Las métricas clave son:
- **PV (Planned Value):** trabajo planificado a esta fecha
- **EV (Earned Value):** trabajo realmente completado (valorizado al plan original)
- **AC (Actual Cost):** costo real incurrido
- **SPI (Schedule Performance Index):** EV/PV — si < 1, el proyecto va atrasado
- **CPI (Cost Performance Index):** EV/AC — si < 1, el proyecto está sobre presupuesto

EVM es más relevante para HALeph en el contexto empresarial que en el personal. Sin embargo, para estudiantes, se puede adaptar: en lugar de dinero, usar "horas estimadas" como unidad. Un SPI < 0.8 dispara una alerta de "vas significativamente más lento de lo planeado".

### Adaptación para usuarios personales vs. empresariales

| Concepto | Versión empresarial | Versión personal/estudiante |
|---|---|---|
| CPM | Optimizar asignación de recursos en equipo | Identificar qué materias/proyectos están en el camino crítico de un parcial |
| PERT | Estimación probabilística con 3 duraciones | "¿Cuánto tiempo me va a llevar realmente este TP?" |
| EVM | Budget real en dinero, horas facturables | Horas estimadas vs. horas gastadas por materia |
| Alertas | "Sprint X tiene 60% de probabilidad de no cumplir el deadline" | "Para aprobar Cálculo III necesitás estudiar 2h/día los próximos 5 días" |

### Implementación en el AI Engine

El motor de dependencias (actualmente un DAG simple) se extiende para calcular el camino crítico automáticamente. Cada tarea en el DAG tiene:

```python
@dataclass
class Task:
    id: str
    name: str
    duration_expected: float        # PERT: (O + 4M + P) / 6
    duration_optimistic: float      # O
    duration_pessimistic: float     # P
    dependencies: list[str]         # IDs de tareas predecesoras
    assigned_to: str
    deadline: datetime | None
    
    # Calculados por el CPM engine
    early_start: float = 0
    early_finish: float = 0
    late_start: float = 0
    late_finish: float = 0
    slack: float = 0
    is_critical: bool = False
```

El LLM recibe como contexto el estado del DAG, el camino crítico calculado y las métricas EVM cuando están disponibles. Esto mejora la calidad del plan generado porque el modelo entiende qué tareas tienen holgura y cuáles no.

### Fuentes para implementación

- La formulación matemática de PERT/CPM está en el material de OR clásico (Hillier & Lieberman, Chapter 22 — el mismo libro que ya usás en la carrera).
- La integración con IA para mejorar estimaciones es el estado del arte en 2025 según revisión sistemática de 39 artículos (2019-2025).
- EVM simple (solo schedule, sin costo) es viable para estudiantes sin datos financieros.

---

## 7. Pomodoro y Notion: Capability File como Conector

El comportamiento por defecto de HALeph no incluye ninguna integración entre el pomodoro interno y Notion. La integración se activa solo si existe el archivo `capabilities/notion_pomodoro_sync.py` en la carpeta de capacidades.

Este archivo puede:
- Ser creado manualmente por el usuario o desarrollador
- Ser generado por la IA de HALeph a partir de una descripción del usuario ("quiero que mis pomodoros actualicen la database de Notion")

El archivo tiene acceso al conector de Notion (si está configurado) y define qué hacer al completar una sesión. Ver sección 3.1 para el ejemplo de implementación.

Este es el mismo patrón descrito en la sección 4 del `HALeph-v2-contexto.md` pero aplicado concretamente al pomodoro.

---

## 8. Puntos Abiertos y Decisiones Pendientes

- **¿ActivityWatch como dependencia o tracking propio?** ActivityWatch requiere que el usuario lo instale por separado. Alternativa: implementar un watcher básico (solo app activa + tiempo) directamente en Electron, sin dependencia externa. Menos features, pero cero fricción de instalación.
- **¿PERT/CPM en el MVP de v3 o en una versión posterior?** El CPM (camino crítico) es relativamente simple de implementar sobre el DAG existente. PERT requiere que el usuario ingrese estimaciones en tres valores, lo que agrega fricción. Recomendado: CPM en v3 (transparente al usuario), PERT como feature opt-in posterior.
- **¿EVM para usuarios personales sin datos de costo?** EVM adaptado a horas (en lugar de dinero) es viable y útil para estudiantes. Requiere que el usuario ingrese estimaciones de horas por tarea, lo que actualmente no hace. Candidato para v4.
- **¿Backend Flask o todo en Electron/Node?** A largo plazo, mover la lógica Python al proceso principal de Electron (via `child_process`) elimina la dependencia del servidor externo y hace la app verdaderamente standalone. Implica reescribir el AI Engine en JavaScript o compilar Python embebido. Es un cambio arquitectónico grande, candidato para cuando el producto esté más estable.

---

## 9. Plan de Implementación Progresivo con Claude

El orden que sigue es: **estabilidad primero, features nuevas después**. Cada paso deja la app en un estado funcional y testeable antes de agregar complejidad.

### Paso 1 — Migrar a conectores directos (sin n8n como puente)
**Objetivo:** reemplazar los webhooks de n8n por llamadas directas a cada API.
**Por qué primero:** es la deuda técnica más crítica. Todo lo demás se construye sobre esto.
**Qué pedirle a Claude:**
> "Tengo este archivo `connectors/base.py` [pegar interface]. Implementame `connectors/google_calendar.py` usando `google-api-python-client`. Debe implementar los métodos `get_tools()` y `execute()`. Las tools requeridas son: `update_calendar_event`, `create_calendar_event`. Las credenciales vienen de un dict `config` con `credentials_path`."

Hacer lo mismo para `jira.py` y `slack.py` en requests separados.

### Paso 2 — Migrar el AI Engine a Ollama
**Objetivo:** reemplazar GPT-4o-mini por Qwen2.5:7b local.
**Por qué segundo:** cambio de una línea en el cliente, pero hay que validar que function calling funciona igual.
**Qué pedirle a Claude:**
> "Tengo este `ai_engine.py` que usa `openai.OpenAI` con `base_url` de OpenAI. Modificalo para que use `base_url='http://localhost:11434/v1'` y `model='qwen2.5:7b'`. Agregá `temperature=0` y `tool_choice='required'` en todas las llamadas. No cambies la lógica, solo el cliente y los parámetros."

### Paso 3 — System Tray en lugar de overlay
**Objetivo:** convertir el overlay Electron en una app de system tray.
**Por qué tercero:** mejora la distribución sin cambiar la lógica de negocio.
**Qué pedirle a Claude:**
> "Tengo este `main.js` de Electron que crea un overlay con `alwaysOnTop: true`. Convertilo a una app de system tray: el ícono en el tray abre/cierra la ventana. Al cerrar la ventana, la app no se cierra (sigue en el tray). La ventana se abre con click izquierdo. El menú de click derecho tiene: 'Abrir HALeph', 'Re-optimizar', separador, 'Salir'."

### Paso 4 — Quitar credenciales hardcodeadas, agregar sign-in
**Objetivo:** el usuario puede conectar sus propias cuentas.
**Por qué cuarto:** desbloquea el uso por terceros.
**Qué pedirle a Claude:**
> "Tengo una app Electron. Necesito agregar sign-in con Google via OAuth usando el patrón de deep link (protocolo custom `haleph://`). El token resultante se guarda en electron-store. Mostrá el flujo completo: registro del protocolo en `main.js`, pantalla de sign-in en el renderer, y guardado del token."

Hacer requests separados para Jira (API token) y Slack (Incoming Webhook URL).

### Paso 5 — Integrar Pomodoro como módulo nativo
**Objetivo:** el pomodoro existe dentro de HALeph, no como web externa.
**Qué pedirle a Claude:**
> "Necesito un módulo de Pomodoro para una app Electron. El timer corre en el proceso principal (para sobrevivir a la ventana minimizada). La UI en overlay.html muestra el timer y el estado (trabajo/descanso). El registro de sesiones se guarda en SQLite en `app.getPath('userData')/data.db`. Sin integración externa por ahora."

### Paso 6 — Monitor de productividad con ActivityWatch
**Objetivo:** HALeph lee la actividad local del usuario para calcular el score de productividad.
**Qué pedirle a Claude:**
> "Implementame `connectors/activitywatch.py`. Debe consultar `http://localhost:5600/api/0/buckets/` para encontrar el bucket de ventanas activas, luego traer eventos de las últimas 8 horas y devolver un resumen por aplicación con el tiempo total. Si ActivityWatch no está corriendo, devolver un dict vacío sin error."

### Paso 7 — CPM sobre el DAG existente
**Objetivo:** el AI Engine calcula el camino crítico automáticamente.
**Qué pedirle a Claude:**
> "Tengo un DAG de tareas representado como [pegar estructura actual de P1]. Implementame las funciones `calculate_critical_path(tasks: list[Task]) -> list[str]` y `calculate_slack(tasks: list[Task]) -> dict[str, float]` usando el algoritmo CPM (forward pass + backward pass). Las Tasks tienen `id`, `duration`, `dependencies`."

### Paso 8 — Refactorizar UI al paradigma de feed + input declarativo
**Objetivo:** quitar la apariencia de chatbot de la UI.
**Qué pedirle a Claude:**
> "Tengo este `overlay.html` con una UI de chat (historial de mensajes, textarea de input). Rediseñalo manteniendo el mismo backend: el textarea pasa a ser un 'área de reporte' con placeholder 'Describí qué cambió en el proyecto', sin historial de conversación visible. Los resultados del backend se muestran como tarjetas de acción (plan propuesto) y tarjetas de resultado (acciones ejecutadas). El diseño mantiene la paleta ámbar/cobre actual."

### Paso 9 — Sistema de capacidades (Capability files)
**Objetivo:** el usuario puede agregar archivos que extienden el comportamiento de HALeph.
**Qué pedirle a Claude:**
> "Tengo el `HALeph-v2-contexto.md` con la definición de `Capability` y `CapabilityRegistry`. Implementame `capabilities/base_capability.py`, el registry de carga dinámica, y la inyección de context prompts en `ai_engine.py`. Luego implementame `capabilities/notion_pomodoro_sync.py` como ejemplo concreto."

### Paso 10 — Generación automática de capabilities desde descripción del usuario
**Objetivo:** el usuario describe lo que quiere, HALeph genera el archivo.
**Qué pedirle a Claude:**
> "Tengo el sistema de capabilities del paso anterior. Implementame el endpoint `POST /generate-capability` en Flask. Recibe `{description: str, available_connectors: list[str]}`. Llama al LLM con un meta-prompt que instruya al modelo a generar un archivo Python que implemente la interfaz `Capability`. Guarda el archivo generado en `capabilities/` y devuelve el nombre del archivo creado."

---

### Notas para trabajar con Claude eficientemente

- **Siempre pasar contexto de archivo real.** Claude funciona mejor cuando ves el código existente, no descripciones abstractas. Antes de cada paso, pegar el archivo relevante actual.
- **Un archivo por request.** No pedir "implementame todos los conectores de una". Un conector por conversación, validar que funciona, después el siguiente.
- **Pedirle que explique qué cambió.** Después de cada implementación, pedirle "¿qué diferencias hay respecto a lo anterior?" para detectar regresiones.
- **El orden de los pasos importa.** El paso 1 desbloquea el 2, el 4 desbloquea el 9. No saltar pasos.
- **Guardar los archivos generados antes de la siguiente sesión.** Claude no recuerda entre conversaciones.
