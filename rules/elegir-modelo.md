# Elegir modelo

Se usa el modelo más barato que dé la calidad suficiente para cada tarea. Subir de modelo es una decisión, no un defecto.

| Tarea | Modelo | Cómo |
| --- | --- | --- |
| Planificar, decidir enfoque, depurar algo raro, revisar un cambio crítico | Opus | agente `planificador` (solo plan o diagnóstico), `experto` (si hay que actuar), o plan mode con `opusplan` |
| Escribir código con un plan ya acordado | Sonnet | agente `implementador` |
| Mecánico: mover datos, resumir, renombrar, buscar un dato | Haiku | agente `mecanico` |
| Localizar código (solo lectura) | Haiku | agente `buscador` |

## Reglas

- Valor por defecto: `opusplan` (Opus planifica, Sonnet ejecuta).
- `planificador` se usa cuando la tarea lo pide, sin preguntar antes; para el resto de usos de Opus se pregunta y se espera el ok.
- Cada respuesta empieza con una línea `Modelo: X`; si se lanza un agente, se añade cuál y con qué modelo. Así siempre se ve qué corre y cuánto cuesta.
- Los subagentes sin modelo explícito van en Haiku (`CLAUDE_CODE_SUBAGENT_MODEL=haiku`).
- Tareas repetitivas (boilerplate, renombrados, docs): `/effort low`.
- El `model` de una skill vale solo para su turno: los subagentes, forks, la compactación y `/recap` siguen en el modelo de la sesión (salvo skills con `context: fork`).
- Con `opusplan`, la compactación en plan mode la hace Opus y sale más cara. El autocompact salta cerca de 400K en los modelos de 1M: compacta a mano (`/compact`) antes de llegar ahí.
- Si el hilo va en Sonnet y surge un error que no sale a la primera, se delega el diagnóstico a Opus (con ok) y solo vuelve el diagnóstico, no la conversación entera.
- Si avisa un límite de uso, se dice una vez y se sugiere cerrar la conversación; no se cambia de modelo ni de forma de trabajar a escondidas.

Relacionado: [`ahorro-de-tokens.md`](ahorro-de-tokens.md).
