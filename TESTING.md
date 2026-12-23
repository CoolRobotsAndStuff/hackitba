# HALeph — Guía de pruebas paso a paso

Instrucciones operativas para probar la app en las dos máquinas. No es
documentación de arquitectura (eso es [ARCHITECTURE.md](ARCHITECTURE.md)); es
el checklist práctico: qué instalar, dónde sacar cada clave, qué comando
correr y qué resultado esperar.

---

## Parte 0 — Conseguir las credenciales (una sola vez)

### Token de Notion (se hace en el navegador, desde cualquier máquina)

1. Entrá a **notion.so/my-integrations** con tu cuenta.
2. **New integration** → nombre `HALeph` → elegí tu workspace → tipo *Internal*.
3. En *Capabilities* dejá activo **Read content**, **Insert content**, **Update content**.
4. **Submit** → copiá el **Internal Integration Secret** (`ntn_…` o `secret_…`). Ese es el token.
5. Conectá tu base de tareas a la integración: abrí la base como página completa
   → menú `⋯` (arriba a la derecha) → **Connections** → buscá `HALeph` → confirmar.
   *Sin este paso la API devuelve "object not found" aunque el token sea válido.*
6. El **ID de la base**: con la base abierta, la URL es
   `notion.so/tuusuario/`**`a1b2c3d4e5f6…`**`?v=…` — el ID son esos 32 caracteres
   hex entre la última `/` y el `?`.

Requisitos de la base para aprovechar todo:
- una propiedad de tipo **Date** (con eso las tareas aparecen en Notion Calendar);
- opcional: una propiedad **Status** o **Select** (estados);
- opcional: una **Relation** hacia la misma base llamada algo como
  `Depends on` / `Bloqueada por` — eso alimenta el orden por dependencias,
  el camino crítico (CPM) y la probabilidad de deadline (PERT).

### API key de Rize (solo en Windows, donde está instalado Rize)

1. Abrí la app de Rize → **Settings** → **API**.
2. **Generate API Key** → copiala. (El acceso a la API requiere plan pago de Rize.)
3. La key sirve desde cualquier máquina — la API es `api.rize.io`, en la nube;
   podés pegarla en el HALeph de Ubuntu aunque Rize corra en Windows.

### Ollama (en la máquina donde corra HALeph)

- **Ubuntu:** `curl -fsSL https://ollama.com/install.sh | sh`
- **Windows:** descargá el instalador de **ollama.com/download** (no requiere
  ninguna herramienta de desarrollo; es un instalador normal).
- En ambos: `ollama pull qwen2.5:7b` (≈4.7 GB, una sola vez). El servicio queda
  corriendo solo; verificá con el navegador en `http://localhost:11434` ("Ollama is running").

---

## Parte A — Ubuntu (esta máquina, modo desarrollo)

```bash
cd ~/Documents/haleph/app
npm install
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox   # después de CADA npm install
unset ELECTRON_RUN_AS_NODE                                  # solo en terminales de VSCode
npm start
```

La app arranca en la bandeja del sistema (tray). La primera vez se abre sola;
después, **Ctrl+Alt+Space** o click en el ícono del tray.

### Secuencia de pruebas (en orden)

| # | Qué hacer | Resultado esperado |
|---|---|---|
| 1 | Abrir la app sin configurar nada | Tarjeta "Estado del sistema": Ollama conectado ✓ (si corre), notion/rize "sin configurar" |
| 2 | Reportar cualquier cosa sin conectores | Plan sin acciones + warning explicando qué falta configurar |
| 3 | Configuración → pegar token + ID de Notion → Guardar → reportar `creá una tarea "prueba haleph" para mañana` | Tarjeta Plan con 1 acción; **Ejecutar** → ✓ verde; la página aparece en la base de Notion y en Notion Calendar |
| 4 | Reportar `la tarea prueba haleph se atrasó dos días` | Plan con `notion_update_task` moviendo la fecha; ejecutar y verificar en Notion |
| 5 | Pegar la API key de Rize → Guardar → reabrir la app | Si el objetivo diario no se cumplió todavía: tarjeta Coach con los minutos de foco de hoy. Historial muestra el registro local del día |
| 6 | Esperar tarjetas de propuesta del coach (o forzarlas: bajá el objetivo con datos ya cargados) | Tarjetas "Propuesta del coach" con Aceptar/Rechazar; aceptar un cambio de objetivo actualiza el valor en Historial |
| 7 | Configuración → Capacidades → describir un comportamiento → **Generar con IA** | Con Ollama corriendo: archivo creado, aparece en la lista **desactivado**; revisarlo con **Abrir carpeta** |
| 8 | Configuración → APIs personalizadas → nombre `petstore`, URL base `https://petstore3.swagger.io/api/v3` → **Descubrir API** | "✓ petstore: N operaciones descubiertas" — prueba real del auto-descubrimiento OpenAPI |
| 9 | Si falla Rize (paso 5) con un error de esquema GraphQL | Es la única consulta no verificada: abrir `https://api.rize.io/api/v1/graphiql`, ajustar la query y pegarla en `app/src/connectors/rize.js` (`SUMMARY_QUERY`) |

---

## Parte B — Windows (máquina limpia, sin herramientas de desarrollo)

En Windows no se instala nada de desarrollo: solo el exe de HALeph y Ollama.

1. **Generar el exe.** Opciones:
   - *En esta Ubuntu* (una vez): `sudo dpkg --add-architecture i386 && sudo apt-get update && sudo apt-get install wine32:i386`, después `cd app && npm run build-win`. Sale `app/dist/HALeph 2.1.0.exe` (portable, un solo archivo).
   - *En cualquier Windows con Node* (por ejemplo CI): mismo `npm run build-win`, sin Wine.
2. **Copiar el portable** a la máquina Windows (pendrive / drive). No requiere instalación: doble click y corre. La primera vez Windows SmartScreen avisa que es un exe sin firmar → **Más información → Ejecutar de todas formas**.
3. **Instalar Ollama para Windows** (ollama.com/download) y en PowerShell: `ollama pull qwen2.5:7b`.
4. **Configurar HALeph**: mismo flujo que en Ubuntu (⚙ → tokens → Guardar). La key de Rize acá es directa: Rize → Settings → API.
5. **Correr la misma secuencia de pruebas** de la Parte A (los pasos 3–8 son idénticos).
6. Notas Windows:
   - La app vive en la **bandeja junto al reloj** (puede quedar en el desborde `^`).
   - Las notificaciones del coach usan el centro de notificaciones de Windows.
   - Datos y capacidades del usuario: `%APPDATA%\haleph\` (carpeta `capabilities\` incluida).

---

## Qué NO está verificado todavía

- La consulta de sesiones de Rize (`SUMMARY_QUERY`) contra su esquema real — paso 9.
- El comportamiento en Windows en runtime (el código es multiplataforma y el
  empaquetado está configurado, pero nadie lo corrió ahí aún).
- Calidad de los planes de `qwen2.5:7b` con bases de Notion grandes; si decae,
  probar `qwen2.5:14b` (Configuración → Modelo) en una máquina con ~10 GB de VRAM.
