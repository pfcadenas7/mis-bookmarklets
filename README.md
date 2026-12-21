# Mis bookmarklets

Colección de bookmarklets (marcadores con JavaScript) para ayudar en revisiones de accesibilidad. Libres para usar y compartir.

## Inspector de foco

Al navegar con **Tab**, recuadra en rosa el elemento enfocado y muestra su etiqueta solo con los atributos que definen el control (`href`, `role`, `tabindex`, `type`, `disabled`, `aria-*`…). Una segunda pulsación del marcador lo apaga.

- El nombre accesible se calcula como en el árbol de accesibilidad: lo oculto con `display:none`, `visibility:hidden` o `aria-hidden="true"` no cuenta. Si el control queda sin nombre, una **Note** explica qué texto o `alt` se está perdiendo.
- Inspecciona controles dentro de iframes del mismo origen. En iframes de otro origen el navegador no lo permite; el panel avisa y ofrece abrirlo en otra pestaña.

Es una ayuda para revisar; confirma los hallazgos en el árbol de accesibilidad de DevTools.

**Instalación**

1. Abre la página de instalación: **https://pfcadenas7.github.io/mis-bookmarklets/inspector-foco.html** (o descarga [`inspector-foco.html`](inspector-foco.html) y ábrela en tu navegador).
2. Arrastra el botón a la barra de marcadores (o crea un marcador y pega como URL el contenido de `inspector-foco.js` precedido de `javascript:`).
3. En cualquier página, pulsa el marcador y navega con Tab.

Archivos:

- `inspector-foco.js`: código fuente legible.
- `inspector-foco.html`: página de instalación con el marcador listo para arrastrar.
