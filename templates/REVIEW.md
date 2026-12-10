# REVIEW.md

Lo que `/code-review` debe mirar en este repo, además de bugs y `CLAUDE.md`. Ajusta cada punto al proyecto y borra lo que no aplique.

## Importante

- Estados de carga, vacío y error en todo lo que pide datos: ninguna pantalla se queda en blanco ni con un spinner infinito.
- Accesibilidad: elementos interactivos accesibles por teclado, `alt` en las imágenes con contenido, `label` en los campos de formulario y contraste suficiente.
- Textos visibles traducidos con el sistema de i18n del proyecto, sin cadenas sueltas en el JSX.
- Nada de secretos, tokens ni URLs internas en el código del cliente.
- Efectos con limpieza (listeners, timers, suscripciones) y sin dependencias que falten.

## No marcar

- Estilo y formato: lo hacen el linter y prettier.
- Nombres o pequeñas refactorizaciones: eso es para `/simplify`.
