[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · Español · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> Esta página es una traducción. Si difiere del [README en inglés](../../README.md), la versión vigente es la inglesa.

# ViewRight

**Una ventana. Todos los documentos.** Una app de escritorio local-first que abre y edita archivos Markdown, Word, PDF, HTML, de imagen y de texto, y busca en ellos, en Windows y macOS. Sin cuenta y sin nube.

![ViewRight: una ventana, todos los documentos](../../docs/launch/assets/viewright-banner.png)

[Sitio web](https://viewright.cc) · [Descargar](https://viewright.cc/downloads/) · [Funciones en detalle](../../docs/FEATURES.md) · [Registro de cambios](../../CHANGELOG.md) · [Cómo contribuir](../../CONTRIBUTING.md)

> **Las descargas son más antiguas que este código fuente y hacen menos cosas.** Por ejemplo, la [página de descargas](https://viewright.cc/downloads/) indica que los PDF son de solo lectura. La tabla siguiente describe el código fuente de este repositorio, versión 0.1.167.

## Qué abre

| Formato | Qué puedes hacer |
|---|---|
| Markdown, MDX | Leerlo como una página con diseño; editarlo directamente en ella o en el código fuente |
| Word (DOCX) | Leer y editar, con los comentarios, el control de cambios, los encabezados y los pies de página a la vista (la edición es experimental) |
| PDF | Editar el texto existente, añadir texto, resaltar, dibujar a mano alzada, poner sellos, rellenar formularios, firmar, reordenar y extraer páginas, aplicar OCR a páginas escaneadas |
| HTML | Vista previa interactiva o sin scripts, edición por bloques, código fuente |
| Imágenes (PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, ICO, HEIC, TIFF) | Ver las imágenes y recorrer una carpeta; recortar, girar, ajustar, cambiar el tamaño, añadir texto, exportar |
| Texto y código (TXT, JSON, YAML, CSV, logs, TS, Python, SQL y más) | Editar como texto sin formato; tablas para CSV, un árbol para JSON, colores y plegado para el código |
| Direcciones web | Abrir una página o un servidor de desarrollo local en una pestaña aislada (sandbox) |

## Lo más destacado

- **Markdown que se lee como un documento.** Los avisos destacados, las listas de pasos, las comparaciones y las preguntas frecuentes se muestran como componentes. Tablas, notas al pie, esquema, resaltado de código (Shiki), fórmulas matemáticas (KaTeX) y diagramas (Mermaid). La página y el código fuente pueden verse en paralelo.
- **Una sola barra de búsqueda en todas partes.** El mismo atajo en todos los formatos, en las pestañas abiertas y en los archivos de texto de una carpeta.
- **Pensada para trabajar con varios archivos a la vez.** Pestañas, dos documentos en paralelo, archivos y carpetas fijados, y restauración de la sesión que recupera los borradores sin guardar.
- **Paleta de comandos** (Ctrl/Cmd+Shift+P), temas claro y oscuro, nueve colores de acento.
- **Una línea de comandos.** `viewright-cli info <file>` describe un archivo, `viewright-cli open <file>` lo abre en la app y `viewright-cli contract --json` describe ambos comandos para scripts y agentes.
- **Una descarga pequeña.** Está hecha con [Tauri](https://tauri.app), así que usa la vista web del sistema (WebKit en macOS, WebView2 en Windows) en lugar de incluir un navegador.

## Qué no hace todavía

- PDF: no reajusta el flujo de los párrafos, no inserta páginas, no edita imágenes ni objetos vectoriales, y no compone texto de derecha a izquierda ni en escrituras complejas.
- DOCX: los archivos reales complejos necesitan más pruebas antes de que puedas confiar en ellos.
- No hay versión para Linux, iOS ni Android.

## Privacidad

Tus documentos se quedan en tu equipo. No hay cuenta, analítica ni telemetría. La app solo puede leer lo que abres o eliges; la parte en Rust comprueba todas las rutas. Un registro de diagnóstico opcional se queda en el dispositivo y puede desactivarse en los ajustes.

La app usa la red únicamente para:

- buscar actualizaciones, cuando lo pides (o al iniciar, si activas esa opción);
- el contenido web que le indicas: Abrir URL, los enlaces que sigues desde un documento y los recursos remotos del Markdown o HTML que abres (las imágenes remotas de Markdown permanecen bloqueadas hasta que las permites);
- en Windows, descargar WebView2 de Microsoft durante la instalación, si falta.

## Instalación

Descárgala desde [viewright.cc/downloads](https://viewright.cc/downloads/). La página indica la versión y el SHA-256 de cada instalador.

- **Windows:** instalador x64 para Windows 10 y 11, firmado.
- **macOS:** DMG, firmado y notarizado.

## Gratuita y de código abierto

La app es gratuita con todas sus funciones, y todas las actualizaciones también lo son: sin licencia que activar, periodo de prueba, funciones bloqueadas ni cuenta.

## Compilar desde el código fuente

**Un clon limpio todavía no compila:** algunas de las versiones de [RightKit](https://github.com/bogusyogi/rightkit) que fija no están publicadas. [state.md](../../state.md) indica lo que falta.

Necesitas Node.js, pnpm 12.29 o posterior, el toolchain de Rust indicado en `rust-toolchain.toml`, los [requisitos previos de Tauri](https://tauri.app/start/prerequisites/) para tu sistema y `gate`, la herramienta de compilación de [RustRight](https://github.com/bogusyogi/rustright).

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

El comportamiento se prueba con recorridos de usuario de extremo a extremo (journeys) que manejan la app real; consulta [docs/TESTING.md](../../docs/TESTING.md).

## Cómo está organizado

La app es React y TypeScript sobre un backend en Rust. La mayor parte de la lógica está en [RightKit](https://github.com/bogusyogi/rightkit), paquetes compartidos con licencia Apache-2.0 para los editores de documentos, el host de archivos, las actualizaciones y los ajustes. Este repositorio contiene lo específico de ViewRight: pantallas, estilos, textos y configuración.

| Carpeta | Qué contiene |
|---|---|
| `src/` | Pantallas, estilos, tema, textos |
| `src-tauri/` | El backend en Rust, la herramienta de línea de comandos y la configuración de Tauri |
| `qa/` | Pruebas de recorridos de usuario para la app real |
| `functions/`, `workers/` | Pequeñas funciones de Cloudflare para las actualizaciones y la lista de espera |
| `legal/` | Aviso de privacidad y avisos de terceros |

## Seguridad

Informa de las vulnerabilidades en privado; consulta [SECURITY.md](../../SECURITY.md).

## Licencia

[Apache License 2.0](../../LICENSE); consulta también [NOTICE](../../NOTICE). Los componentes de terceros incluidos conservan sus propias licencias, enumeradas en [los avisos de terceros](../../legal/THIRD_PARTY_NOTICES.md). El nombre y los logotipos de ViewRight no están cubiertos por la licencia.

Hecho por [Orthic Labs](https://orthiclabs.com), nombre comercial de Rotten Hand LLC.
