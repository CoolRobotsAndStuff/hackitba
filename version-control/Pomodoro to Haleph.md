# Documento de Arquitectura: Transición a Súper App Local (Overlay)

## 1. Contexto y Problema Original
Veníamos trabajando en una **Web App de Pomodoro** pensada para ser incrustada (embed) directamente en Notion. Esta app incluía:
* Un temporizador (Pomodoro).
* Un heatmap (calendario de contribuciones) específico para visualizar en qué fechas se trabajó con ciertos elementos de Notion.
* Vistas de estadísticas de trabajo.

En paralelo, se inició el desarrollo de un **segundo proyecto**: una aplicación local tipo *Overlay*, diseñada para conectarse a múltiples APIs (Notion, Google Calendar, etc.). Sus funciones principales son:
* **Automatización y reprogramación inteligente:** Si hay un atraso, ajusta automáticamente las fechas en las apps correspondientes, respetando deadlines inamovibles.
* **Planificación predictiva:** Genera planes de acción y crea instancias en las distintas apps basándose en un historial de hábitos, productividad y tiempo disponible.

**El conflicto:** La arquitectura inicial quedó chica. Las ideas del Overlay empezaron a pisarse con las funcionalidades pendientes de la Web App de Pomodoro. Mantener una herramienta aislada para Notion y otra global generaba redundancia de datos y rompía la consistencia del sistema (ej. tener que separar el historial del Pomodoro del historial que usa la IA para planificar). Además, la vista incrustada en Notion presentaba limitaciones estéticas y operativas.

---

## 2. El Diagnóstico
El Pomodoro y el Overlay no son dos productos distintos. Para que el motor de automatización del Overlay funcione y pueda reprogramar tareas de manera realista, necesita **datos empíricos continuos**. 

El Pomodoro es, en realidad, el módulo de recolección de datos (el sensor/input) que alimenta al cerebro de automatización (el backend). Si se mantienen separados, el planificador inteligente se queda ciego.

---

## 3. La Solución: Unificación en el Overlay Local
La decisión estratégica es **descartar la Web App incrustable para Notion** y absorber sus componentes dentro de la aplicación local (Overlay). Esto centraliza la recolección de datos y le da vía libre a la IA para operar sobre un historial unificado.

### Componentes de la Nueva Arquitectura:

#### A. El Temporizador (Global como Sensor)
* Deja de ser exclusivo de Notion. Pasa a ser el **temporizador maestro del sistema operativo**.
* Al iniciar un bloque de trabajo, el Overlay registra (manual o mediante API) en qué entorno se está trabajando (ej. un apunte en Obsidian, una guía práctica en Notion).
* Toda esta telemetría alimenta una base de datos central de hábitos, esencial para que el planificador calcule tiempos reales de ejecución.

#### B. El Heatmap (Global con Filtros Dinámicos)
* En lugar de tener un heatmap aislado dentro de Notion y buscar plugins similares para Obsidian, **el heatmap vive en el dashboard del Overlay**.
* Muestra el esfuerzo consolidado de todo el ecosistema.
* Se implementarán **filtros por aplicación o dominio**. Si se quiere ver solo el trabajo invertido en la base de datos de Notion, se aplica un filtro temporal. Esto mantiene la especificidad sin fragmentar la interfaz.

#### C. El Motor de Automatización (Backend)
* Opera en segundo plano detrás de la interfaz del Overlay.
* Consume el historial unificado del temporizador para ejecutar la reprogramación de tareas, el cálculo de dependencias y las llamadas simultáneas a las APIs (Google Calendar, Notion, etc.).

## 4. Objetivo para Claude
A partir de ahora, todo el esfuerzo de desarrollo (lógica del temporizador, gráficos del heatmap y motor de reprogramación) debe integrarse bajo el repositorio y la arquitectura de la **aplicación Overlay local**. Debemos adaptar el código que ya teníamos de la web app para que funcione como módulos dentro de este nuevo entorno unificado.