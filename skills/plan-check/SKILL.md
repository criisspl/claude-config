---
name: plan-check
description: Use when the user asks whether the implementation follows the agreed plan, or to check plan adherence of the current branch (for example /plan-check PLAN.md) after implementing or after a compaction.
argument-hint: "[ruta del plan] [rama base]"
disable-model-invocation: true
---

Comprueba si la rama sigue el plan acordado, con una lectura aislada: la autoevaluación del hilo no ve bien las desviaciones, sobre todo después de compactar. Solo lectura.

1. Plan: la ruta del argumento; si no hay, `PLAN.md` en la raíz o el último plan aprobado en esta conversación (cópialo literal, sin resumirlo). Si no hay ninguno, pregunta y para.
2. Base: el segundo argumento, o la rama por defecto (normalmente `main`).
3. Lanza el agente `revisor-pr` con solo esto: «Modo plan. Plan: <plan>. Base: <base>.». No le pases la conversación ni tu opinión sobre cómo ha ido.
4. Enseña su respuesta tal cual. Si hay `falta` o `fuera de plan`, pregunta si se arregla, se actualiza el plan o se deja así.
