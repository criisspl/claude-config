# Office

Only the roles the task needs, one agent per role. The `skill-router` hook may suggest one. A *manual* skill (`refine`, `decompose`, `delivery`: they write to Jira) is suggested to the person, never run on its own.

| Role | Agent | Skills |
| --- | --- | --- |
| PM / PO | session + `mecanico` | — |
| Tech Lead | `planificador` (Opus) | `refine`, `delivery`, `plan` |
| Dev | `implementador` | `implement` |
| QA | `revisor-pr` | `audit`, `qa` |
| UX | `visual` | `civitatis-ds` |
