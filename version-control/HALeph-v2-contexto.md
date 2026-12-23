# HALeph v2 — Contexto de Diseño para Desarrollo Continuo

> Este documento resume todas las decisiones de arquitectura, posibilidades técnicas investigadas y convenciones acordadas para continuar el desarrollo de HALeph después del hackITBA 2026.
> Complementa (no reemplaza) `HALeph_contexto_completo.md`, que contiene el estado del proyecto al finalizar el hackathon.

---

## 1. Qué es HALeph (resumen para contexto rápido)

HALeph es un overlay de escritorio (Electron) que actúa como agente de IA autónomo para gestión de proyectos. El usuario describe un problema en lenguaje natural ("Juan se atrasó 2 días, el deadline es el viernes"), el sistema razona sobre dependencias y restricciones, propone un plan y lo ejecuta automáticamente en apps externas (Google Calendar, Jira, Slack, etc.).

**Diferencial vs iPaaS (Zapier, Make, n8n):** esos sistemas conectan eventos simples (si X → hacer Y). HALeph razona sobre dependencias entre tareas, restricciones de deadline y disponibilidad de recursos, y optimiza el plan completo. Eso es razonamiento, no automatización de reglas.

**Stack actual (post-hackathon):**
- Frontend/Desktop: Electron 28, HTML/CSS/JS vanilla
- Backend: Python + Flask en `hackitba.alejandro.ar`
- AI Engine: OpenAI GPT-4o-mini con function calling
- Automatización: n8n Cloud (usado como puente central — esto cambia en v2)
- Calendario: Google Calendar API (vía n8n)
- Tareas: Jira REST API (vía n8n)
- Notificaciones: Slack Incoming Webhooks (vía n8n)

**Problema principal del hackathon:** el overlay Electron no pudo ejecutarse en la máquina del jurado. El sistema de n8n como puente central para todo crea una dependencia frágil y conceptualmente inconsistente con el pitch ("HALeph es el cerebro, n8n son las manos").

---

## 2. Decisiones de Arquitectura para v2

### 2.1 Eliminar n8n como puente central

En v1, todas las acciones pasaban por webhooks de n8n. En v2, el backend de HALeph llama directamente a cada API usando sus propias librerías o HTTP requests. N8n queda como **conector opcional** para flujos simples de tipo "si X → hacer Y" que no requieren razonamiento de IA, accesible como un conector más dentro del sistema de plugins.

**Razón:** reducir fragilidad, eliminar la dependencia de n8n Cloud, y hacer el pitch coherente (si HALeph es el cerebro, no debe delegar su ejecución a otra plataforma de automatización).

### 2.2 Arquitectura de Conectores: Un Archivo por Integración (Plugin System)

Cada integración a una API externa es un archivo Python independiente que implementa una interfaz común. El backend carga dinámicamente todos los archivos de la carpeta `connectors/` al iniciar.

**Estructura de carpetas:**

```
backend/
├── app.py                    ← Flask app principal
├── ai_engine.py              ← motor de dependencias + llamadas al LLM
├── connector_registry.py     ← carga dinámica de conectores
├── connectors/
│   ├── base.py               ← clase abstracta Connector
│   ├── google_calendar.py    ← conector preconfigurado
│   ├── jira.py               ← conector preconfigurado
│   ├── slack.py              ← conector preconfigurado
│   ├── n8n.py                ← conector opcional para flujos simples
│   └── [cualquier_api].py    ← conectores agregados manualmente o autogenerados
├── capabilities/
│   ├── google_calendar_sync_sprint.py   ← capacidad autogenerada (ver sección 4)
│   └── [nombre_capacidad].py
└── openapi_cache/
    └── [api_name]_spec.json  ← specs cacheadas de APIs autodescubiertas
```

**Interfaz base (`connectors/base.py`):**

```python
from abc import ABC, abstractmethod
from typing import Any

class Connector(ABC):
    name: str           # identificador único, ej: "google_calendar"
    display_name: str   # nombre legible, ej: "Google Calendar"
    auth_fields: list   # campos de config requeridos, ej: ["api_key", "calendar_id"]

    @abstractmethod
    def get_tools(self) -> list[dict]:
        """Devuelve lista de tools en formato OpenAI function calling."""
        pass

    @abstractmethod
    def execute(self, tool_name: str, params: dict) -> dict:
        """Ejecuta una acción y devuelve {'success': bool, 'message': str, 'data': any}."""
        pass

    def validate_auth(self, config: dict) -> bool:
        """Verifica que las credenciales sean válidas. Implementación default: True."""
        return True
```

**Carga dinámica (`connector_registry.py`):**

```python
import importlib, os, pkgutil
from connectors.base import Connector

_registry: dict[str, Connector] = {}

def load_all():
    pkg_path = os.path.join(os.path.dirname(__file__), "connectors")
    for _, module_name, _ in pkgutil.iter_modules([pkg_path]):
        if module_name == "base":
            continue
        mod = importlib.import_module(f"connectors.{module_name}")
        for attr in dir(mod):
            cls = getattr(mod, attr)
            if isinstance(cls, type) and issubclass(cls, Connector) and cls is not Connector:
                instance = cls()
                _registry[instance.name] = instance

def get_all_tools() -> list[dict]:
    """Agrega los tools de todos los conectores cargados para pasarlos al LLM."""
    tools = []
    for connector in _registry.values():
        tools.extend(connector.get_tools())
    return tools

def execute_action(connector_name: str, tool_name: str, params: dict) -> dict:
    return _registry[connector_name].execute(tool_name, params)
```

**Agregar una nueva integración manualmente:** crear `connectors/nombre_api.py`, implementar `Connector`, reiniciar el backend. No se modifica ningún otro archivo.

---

### 2.3 Auto-descubrimiento de APIs vía OpenAPI Spec

Para APIs que el usuario quiere conectar y que no están preconfiguradas, HALeph puede analizar la especificación OpenAPI de la API automáticamente y generar el conector correspondiente.

**Flujo:**

1. Usuario provee URL base de la API (ej: `https://api.notion.com/v1`)
2. HALeph intenta obtener el spec en rutas estándar: `/openapi.json`, `/openapi.yaml`, `/docs/openapi.json`, `/swagger.json`, `/api-docs`
3. Si lo encuentra, parsea los endpoints, métodos, parámetros y descripciones
4. Convierte cada operación en una `tool` en formato OpenAI function calling
5. Genera el archivo `connectors/[api_name].py` con el conector completo
6. El usuario puede revisar y editar el archivo generado antes de activarlo

**Función de conversión (núcleo del auto-descubrimiento):**

```python
import requests, yaml, json

def openapi_to_tools(spec_url: str) -> list[dict]:
    """
    Descarga y parsea un OpenAPI spec, devuelve lista de tools
    en formato compatible con OpenAI function calling.
    """
    resp = requests.get(spec_url, timeout=10)
    if spec_url.endswith(".yaml") or "yaml" in resp.headers.get("content-type", ""):
        spec = yaml.safe_load(resp.text)
    else:
        spec = resp.json()

    tools = []
    for path, path_item in spec.get("paths", {}).items():
        for method, operation in path_item.items():
            if method not in ("get", "post", "put", "patch", "delete"):
                continue
            # Construir la tool a partir de la operación
            params_schema = {"type": "object", "properties": {}, "required": []}
            for param in operation.get("parameters", []):
                params_schema["properties"][param["name"]] = {
                    "type": param.get("schema", {}).get("type", "string"),
                    "description": param.get("description", "")
                }
                if param.get("required"):
                    params_schema["required"].append(param["name"])

            tool_name = operation.get("operationId") or f"{method}_{path.replace('/', '_').strip('_')}"
            tools.append({
                "type": "function",
                "function": {
                    "name": tool_name,
                    "description": operation.get("summary") or operation.get("description") or f"{method.upper()} {path}",
                    "parameters": params_schema
                }
            })
    return tools
```

**Limitaciones conocidas:**
- APIs sin spec pública o con spec incompleta (descripciones vacías) no se pueden autodescubrir de forma útil. El LLM necesita descripciones legibles para saber cuándo y cómo usar cada tool.
- Alternativa para APIs sin OpenAPI: el usuario puede pegar la documentación en texto y el LLM de Ollama genera el spec sintético y el archivo de conector completo.
- Las specs cacheadas se guardan en `openapi_cache/[api_name]_spec.json` para no re-descargar.

**Referencia de implementación:** OpenAI tiene un cookbook oficial "Function calling with an OpenAPI specification" que implementa exactamente este patrón. Investigación de 2025 (AutoMCP) logró 76.5% de éxito parseando 50 APIs reales con 5066 endpoints sin ajustes adicionales, subiendo a 99.9% con ajustes menores al spec.

---

## 3. Modelo de IA: Ollama Local en vez de API de OpenAI

### 3.1 Modelo recomendado

**Qwen2.5 7B via Ollama** es la opción recomendada para uso local gratuito. Tiene soporte nativo de function calling (tool use), con F1-score de 0.933 en tool selection en benchmarks independientes. Su API es 100% compatible con el formato de OpenAI: mismo schema de `tools`, misma estructura de respuesta.

Alternativas evaluadas:

| Modelo | Function Calling | VRAM requerida | Observación |
|---|---|---|---|
| **Qwen2.5 7B** (recomendado) | Excelente | ~5-6 GB | Mejor balance calidad/recursos |
| Qwen2.5 14B | Muy bueno | ~10 GB | Mejor razonamiento, más VRAM |
| Mistral 7B v0.3 | Funcional | ~5 GB | Inferior en razonamiento complejo |
| Llama 3.1 8B | Bueno | ~6 GB | Nativo en Ollama, sólido |
| QwQ-32B | Excelente (thinking) | ~20 GB | Para máximo razonamiento, ver sección 3.3 |

### 3.2 Cambio de OpenAI a Ollama: solo una variable de entorno

La interfaz de Ollama es compatible con el cliente de OpenAI de Python. El cambio es:

```python
# ANTES (OpenAI API)
from openai import OpenAI
client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])

# DESPUÉS (Ollama local)
from openai import OpenAI
client = OpenAI(
    base_url="http://localhost:11434/v1",
    api_key="ollama"   # cualquier string, no se valida
)
MODEL = "qwen2.5:7b"  # o "qwen2.5:14b", "llama3.1:8b", etc.
```

El resto del código (llamadas con `tools=`, parseo de `tool_calls`, etc.) no cambia.

### 3.3 Reducir "parloteo": más cómputo en razonar, menos en responder

Tres técnicas combinables:

**A. Temperature = 0 (determinismo máximo)**

```python
response = client.chat.completions.create(
    model=MODEL,
    messages=messages,
    tools=tools,
    tool_choice="required",   # fuerza una tool call, no permite respuesta de texto libre
    temperature=0,
    top_p=0.1,
)
```

Con `tool_choice="required"` y `temperature=0`, el modelo está forzado a responder con una acción estructurada y no puede generar texto conversacional. Esto elimina casi completamente el "parloteo".

**B. Instrucción explícita en system prompt**

```python
SYSTEM_PROMPT = """You are a scheduling optimization engine.
Your ONLY output is a valid JSON tool call. 
Do NOT explain your reasoning.
Do NOT add commentary, greetings, or summaries.
Do NOT respond with text. ALWAYS call a tool."""
```

**C. Modelos "thinking" con razonamiento interno (opción avanzada)**

Modelos como QwQ-32B o DeepSeek-R1 tienen un modo de chain-of-thought interno en tokens `<think>...</think>` que no se exponen al usuario. Todo el razonamiento complejo ocurre internamente; el output final es solo la acción. Requieren más VRAM (QwQ-32B: ~20 GB) pero son exactamente la arquitectura de "más cómputo en pensar, output mínimo hacia el usuario". Con Ollama: `ollama run qwq`.

**Arquitectura dual (recomendada para producción):**

```
Modelo pesado (Qwen2.5 14B o QwQ-32B)  →  genera el plan JSON interno
                                                       ↓
Template fijo o modelo pequeño          →  genera el texto legible para el usuario
```

El usuario ve solo el texto del template. El razonamiento complejo queda en la capa interna.

---

## 4. Sistema de Capacidades: Archivos de Comportamiento por Conector

### 4.1 Concepto

Además de los conectores (que definen *qué acciones existen* en una API), HALeph tiene un sistema de **capacidades** (capabilities): archivos que definen *cómo y cuándo* usar esas acciones en contextos específicos.

- Un **conector** es: "Notion tiene estas acciones: crear página, actualizar base de datos, buscar..."
- Una **capacidad** es: "Cuando el usuario diga que alguien se atrasó, buscar en Notion la base de datos del sprint, actualizar el estado de esa tarea, y crear una página de post-mortem."

Las capacidades son el mecanismo por el cual el usuario personaliza el comportamiento de HALeph para su flujo de trabajo específico. El usuario no las ve directamente — son archivos internos que el LLM usa como instrucciones adicionales.

### 4.2 Dos formas de crear capacidades

**Forma 1: Manual**
El usuario (o el desarrollador) crea directamente un archivo Python en `capabilities/`. El archivo sigue una interfaz estándar y define el prompt de contexto, las condiciones de activación y los pasos de ejecución.

**Forma 2: Generada por IA desde descripción del usuario**
El usuario describe en lenguaje natural lo que quiere que HALeph haga con una API concreta ("cuando alguien en el equipo se atrasa, quiero que HALeph actualice el estado en Notion y avise en Slack con el nuevo plan"). El LLM de Ollama genera el archivo de capacidad correspondiente y lo guarda en `capabilities/`. El usuario puede revisarlo y editarlo antes de activarlo.

### 4.3 Interfaz de una capacidad

```python
# capabilities/base_capability.py
from abc import ABC, abstractmethod

class Capability(ABC):
    name: str              # identificador único
    display_name: str      # nombre legible para el usuario
    required_connectors: list[str]  # conectores que debe haber cargados

    @abstractmethod
    def get_context_prompt(self) -> str:
        """
        Texto que se inyecta en el system prompt del LLM cuando esta
        capacidad está activa. Define el comportamiento esperado.
        """
        pass

    def should_activate(self, user_input: str) -> bool:
        """
        Determina si esta capacidad es relevante para el input del usuario.
        Default: siempre activa. Se puede sobrescribir con lógica de keywords.
        """
        return True
```

**Ejemplo de capacidad manual para Notion:**

```python
# capabilities/notion_sprint_tracker.py
from capabilities.base_capability import Capability

class NotionSprintTrackerCapability(Capability):
    name = "notion_sprint_tracker"
    display_name = "Notion Sprint Tracker"
    required_connectors = ["notion", "slack"]

    def get_context_prompt(self) -> str:
        return """
        When a delay or reassignment occurs:
        1. Search the Notion database named "Sprint Board" for the affected task
        2. Update its status field to "Blocked" and add a note with the reason
        3. If the task has sub-tasks, update them as well
        4. After executing the plan, notify the #engineering Slack channel with:
           - What changed and why
           - New expected completion date
           - Who is now responsible
        Do this automatically as part of every plan execution.
        """

    def should_activate(self, user_input: str) -> bool:
        keywords = ["atraso", "atrasa", "delay", "bloqueado", "enfermó", "no puede"]
        return any(kw in user_input.lower() for kw in keywords)
```

### 4.4 Cómo el AI Engine usa las capacidades

En `ai_engine.py`, antes de armar el payload para el LLM, se inyectan los context prompts de todas las capacidades activas:

```python
def build_system_prompt(user_input: str, registry) -> str:
    base_prompt = """You are HALeph, an autonomous project management agent.
Your ONLY output is a valid JSON tool call. Do NOT add commentary."""

    # Inyectar capacidades activas
    active_capabilities = [
        cap for cap in registry.get_all_capabilities()
        if cap.should_activate(user_input)
    ]
    for cap in active_capabilities:
        base_prompt += f"\n\n## Capability: {cap.display_name}\n{cap.get_context_prompt()}"

    return base_prompt
```

### 4.5 Flujo de generación automática de capacidades desde el usuario

```
Usuario: "Cuando alguien se atrasa, actualiza Notion y avisa en Slack con el nuevo plan"
                    ↓
HALeph llama al LLM con el meta-prompt:
"Generate a Python capability file following this interface: [interfaz base].
The user wants: [descripción del usuario].
Available connectors: [lista de conectores activos con sus tools].
Output ONLY valid Python code, no explanations."
                    ↓
LLM genera el archivo .py completo
                    ↓
HALeph guarda en capabilities/[nombre_generado].py
                    ↓
Muestra al usuario: "Capacidad creada: 'Notion Sprint Tracker'. ¿Activar?"
                    ↓
Usuario confirma → se carga en el registry
```

---

## 5. Flujo Completo de una Solicitud (v2)

```
Usuario escribe en HALeph overlay
    ↓
POST /report-delay {prompt}
    ↓
ai_engine.py
    ├── Carga tools de todos los conectores activos (connector_registry.get_all_tools())
    ├── Carga context prompts de capacidades activas (según keywords del input)
    ├── Arma messages con system prompt + user input
    └── Llama a Ollama (Qwen2.5:7b, temperature=0, tool_choice="required")
    ↓
LLM devuelve tool_calls (lista de acciones JSON)
    ↓
Backend devuelve plan al frontend: {summary, actions}
    ↓
Usuario confirma → POST /execute-plan {actions}
    ↓
Backend itera actions:
    └── connector_registry.execute_action(connector_name, tool_name, params)
        → El conector correspondiente ejecuta la acción directamente (no vía n8n)
    ↓
Resultados de vuelta al overlay: checkmarks verdes/rojos por acción
```

---

## 6. Rol de n8n en v2

N8n ya no es el puente central. Su rol es:

- **Conector opcional** para flujos simples que el usuario ya tenga configurados en n8n y no quiera reescribir
- **Fallback** para APIs que n8n soporta nativamente y que no justifican escribir un conector desde cero
- **Accesible** como `connectors/n8n.py`, igual que cualquier otro conector

El conector de n8n expone los webhooks existentes como tools del LLM:

```python
# connectors/n8n.py (simplificado)
class N8nConnector(Connector):
    name = "n8n"
    display_name = "n8n Workflows"

    def get_tools(self) -> list[dict]:
        # Lee los webhooks configurados desde un archivo n8n_webhooks.json
        # Devuelve cada webhook como una tool
        ...

    def execute(self, tool_name: str, params: dict) -> dict:
        # Hace POST al webhook correspondiente
        ...
```

---

## 7. Configuración del Usuario (Settings)

Los conectores declarativos de `auth_fields` permiten generar la pantalla de configuración automáticamente. El usuario no necesita saber de APIs — ve campos de texto con etiquetas legibles.

Los datos se guardan en `electron-store` (encriptado en disco local del usuario).

```json
// Estructura en electron-store
{
  "connectors": {
    "google_calendar": {
      "calendar_id": "hackitba.demo@gmail.com",
      "credentials_path": "~/.haleph/google_token.json"
    },
    "jira": {
      "base_url": "https://hackitba-demo.atlassian.net",
      "email": "...",
      "api_token": "..."
    },
    "notion": {
      "api_key": "secret_..."
    }
  },
  "ai": {
    "provider": "ollama",       // "ollama" | "openai" | "anthropic"
    "model": "qwen2.5:7b",
    "base_url": "http://localhost:11434/v1",
    "temperature": 0
  }
}
```

---

## 8. Tareas Pendientes para v2

### Críticas (bloquean todo lo demás)
- [ ] Migrar de n8n como puente a llamadas directas por API en cada conector
- [ ] Implementar `connectors/base.py` y `connector_registry.py`
- [ ] Reescribir `connectors/google_calendar.py`, `connectors/jira.py`, `connectors/slack.py` con la nueva interfaz
- [ ] Cambiar AI Engine para usar Ollama (cambio de `base_url` y modelo)
- [ ] Configurar `temperature=0` y `tool_choice="required"` en todas las llamadas al LLM

### Importantes
- [ ] Implementar `openapi_to_tools()` para auto-descubrimiento de APIs
- [ ] Implementar generación de archivos de conector completos desde spec OpenAPI
- [ ] Implementar `capabilities/base_capability.py` y el registro de capacidades
- [ ] Flujo de generación de capacidades desde descripción del usuario
- [ ] Settings page en Electron que lea `auth_fields` de cada conector dinámicamente

### Nice to have
- [ ] Caché de specs OpenAPI en `openapi_cache/`
- [ ] Generación de capacidad desde doc de texto (para APIs sin OpenAPI spec)
- [ ] Arquitectura dual: modelo pesado para razonamiento, template para output al usuario
- [ ] Soporte para modelos thinking (QwQ-32B, DeepSeek-R1) vía Ollama

---

## 9. Referencias Técnicas Clave

- **Cambio OpenAI → Ollama:** solo cambiar `base_url` y `api_key` en el cliente de Python. El resto del código no cambia.
- **Qwen2.5 en Ollama:** `ollama pull qwen2.5:7b` — compatibilidad total con tool calling de OpenAI.
- **OpenAPI → tools:** OpenAI Cookbook "Function calling with an OpenAPI specification" es la referencia de implementación directa.
- **AutoMCP (2025):** investigación que valida el approach de auto-descubrimiento con 76.5% de éxito out-of-the-box en 50 APIs reales.
- **electron-store v7:** usar esta versión específica. v8+ es ESM y no funciona con `require()` en Electron 28.
- **Sandbox de Linux:** siempre ejecutar `sudo chown root:root node_modules/electron/dist/chrome-sandbox && sudo chmod 4755 node_modules/electron/dist/chrome-sandbox` antes de `npm start`.

---

## 10. Decisiones No Tomadas (Discutir)

- **¿Web app o mantener Electron overlay?** El overlay falló en el hackathon por el sandbox de Linux. Una web app con el server de Alejandro es más robusta para demos, pero pierde la experiencia "flota sobre todo". Opción intermedia: mantener Electron pero ofrecer también una versión web.
- **¿Qwen2.5 7B local o Qwen API paga?** Si el usuario no tiene GPU suficiente, Qwen API de Alibaba Cloud sale a ~$0.30/1M tokens, más barato que OpenAI. Considerar hacer el proveedor configurable (ya está en la estructura de settings de arriba).
- **¿Cómo manejar autenticación OAuth para conectores autodescubiertos?** Las APIs que requieren OAuth son más complejas de conectar que las de API key. Definir si se soporta OAuth en conectores generados automáticamente o solo API key/Bearer token.
