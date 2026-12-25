---
paths:
  - "**/*.test.*"
  - "**/*.spec.*"
---

# Sample rule: tests

This rule only loads when Claude reads files that match `paths`.

- One test per behavior; name in the imperative or «should …».
- No `.only(` or `console.log` in what gets committed.
- Don't weaken or delete a test to make it pass: fix the code.
