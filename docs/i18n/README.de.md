[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · Deutsch · [हिन्दी](README.hi.md)

> Diese Seite ist eine Übersetzung. Weicht sie vom [englischen README](../../README.md) ab, gilt die englische Fassung.

# ViewRight

**Ein Fenster. Jedes Dokument.** Eine Local-First-Desktop-App, die Markdown, Word, PDF, HTML, Bilder und Textdateien öffnet, bearbeitet und durchsucht, unter Windows und macOS. Kein Konto, keine Cloud.

![ViewRight: ein Fenster, jedes Dokument](../../docs/launch/assets/viewright-banner.png)

[Website](https://viewright.cc) · [Download](https://viewright.cc/downloads/) · [Funktionen im Detail](../../docs/FEATURES.md) · [Changelog](../../CHANGELOG.md) · [Mitwirken](../../CONTRIBUTING.md)

> **Die Downloads sind älter als dieser Quellcode und können weniger.** Zum Beispiel führt die [Downloadseite](https://viewright.cc/downloads/) PDF als schreibgeschützt auf. Die folgende Tabelle beschreibt den Quellcode hier, Version 0.1.167.

## Was ViewRight öffnet

| Format | Was du damit tun kannst |
|---|---|
| Markdown, MDX | Als gestaltete Seite lesen; direkt in der Seite oder im Quelltext bearbeiten |
| Word (DOCX) | Lesen und bearbeiten; Kommentare, nachverfolgte Änderungen, Kopf- und Fußzeilen werden angezeigt (das Bearbeiten ist experimentell) |
| PDF | Vorhandenen Text bearbeiten, Text hinzufügen, hervorheben, freihändig zeichnen, stempeln, Formulare ausfüllen, unterschreiben, Seiten umordnen und extrahieren, OCR für gescannte Seiten |
| HTML | Interaktive Vorschau oder Vorschau ohne Skripte, Bearbeitung in Blöcken, Quelltext |
| Bilder (PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, ICO, HEIC, TIFF) | Ansehen und durch einen Ordner blättern; zuschneiden, drehen, anpassen, Größe ändern, Text hinzufügen, exportieren |
| Text und Code (TXT, JSON, YAML, CSV, Logs, TS, Python, SQL und mehr) | Als reinen Text bearbeiten; Tabellen für CSV, eine Baumansicht für JSON, Syntaxfarben und Code-Faltung für Code |
| Webadressen | Eine Seite oder einen lokalen Entwicklungsserver in einem Sandbox-Tab öffnen |

## Highlights

- **Markdown, das sich wie ein Dokument liest.** Callouts, Schrittlisten, Vergleiche und FAQs werden als Komponenten dargestellt. Tabellen, Fußnoten, Gliederung, Syntaxhervorhebung (Shiki), Formeln (KaTeX) und Diagramme (Mermaid). Seite und Quelltext lassen sich nebeneinander anzeigen.
- **Überall dieselbe Suchleiste.** Dasselbe Tastenkürzel in jedem Format, über alle offenen Tabs hinweg und in den Textdateien eines Ordners.
- **Für mehrere Dateien gleichzeitig gemacht.** Tabs, zwei Dokumente nebeneinander, angeheftete Dateien und Ordner sowie eine Sitzungswiederherstellung, die nicht gespeicherte Entwürfe zurückholt.
- **Befehlspalette** (Strg/Cmd+Umschalt+P), helles und dunkles Design, neun Akzentfarben.
- **Eine Kommandozeile.** `viewright-cli info <file>` beschreibt eine Datei, `viewright-cli open <file>` öffnet sie in der App, und `viewright-cli contract --json` beschreibt beide Befehle für Skripte und Agenten.
- **Ein kleiner Download.** Die App ist mit [Tauri](https://tauri.app) gebaut und nutzt deshalb die Web-Ansicht des Systems (WebKit unter macOS, WebView2 unter Windows), statt einen Browser mitzuliefern.

## Was ViewRight noch nicht kann

- PDF: kein Neuumbruch von Absätzen, kein Einfügen von Seiten, keine Bearbeitung von Bildern oder Vektorobjekten, kein Text-Shaping für linksläufige und komplexe Schriften.
- DOCX: Komplexe Dateien aus der Praxis müssen noch gründlicher getestet werden, bevor du dich darauf verlassen kannst.
- Kein Build für Linux, iOS oder Android.

## Datenschutz

Deine Dokumente bleiben auf deinem Computer. Es gibt kein Konto, keine Analysedienste und keine Telemetrie. Die App kann nur lesen, was du öffnest oder auswählst; der Rust-Teil prüft jeden Pfad. Ein optionales Diagnoseprotokoll bleibt auf dem Gerät und lässt sich in den Einstellungen abschalten.

Die App nutzt das Netzwerk nur für:

- Updateprüfungen, wenn du eine anstößt (oder beim Start, falls du das einschaltest);
- Webinhalte, die du selbst ansteuerst: „URL öffnen“, Links, denen du aus einem Dokument folgst, und externe Ressourcen in Markdown oder HTML, das du öffnest (externe Bilder in Markdown bleiben blockiert, bis du sie zulässt);
- unter Windows das Herunterladen von Microsofts WebView2 während der Installation, falls es fehlt.

## Installation

Download unter [viewright.cc/downloads](https://viewright.cc/downloads/). Die Seite nennt Version und SHA-256 jedes Installers.

- **Windows:** x64-Installer für Windows 10 und 11, signiert.
- **macOS:** DMG, signiert und notarisiert.

## Kostenlos und Open Source

Die App ist mit allen Funktionen kostenlos, und jedes Update ist kostenlos: kein Lizenzkauf, keine Testphase, keine gesperrten Funktionen, kein Konto.

## Aus dem Quellcode bauen

**Ein frischer Klon lässt sich noch nicht bauen:** Einige der fest vorgegebenen [RightKit](https://github.com/bogusyogi/rightkit)-Versionen sind nicht veröffentlicht. In [state.md](../../state.md) steht, was noch fehlt.

Du brauchst Node.js, pnpm 12.29 oder neuer, die in `rust-toolchain.toml` angegebene Rust-Toolchain, die [Tauri-Voraussetzungen](https://tauri.app/start/prerequisites/) für dein System und `gate`, das Build-Werkzeug aus [RustRight](https://github.com/bogusyogi/rustright).

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

Das Verhalten wird mit Journeys getestet, also End-to-End-Tests, die die echte App bedienen; siehe [docs/TESTING.md](../../docs/TESTING.md).

## Aufbau

Die App besteht aus React und TypeScript auf einem Rust-Backend. Der größte Teil der Logik liegt in [RightKit](https://github.com/bogusyogi/rightkit), gemeinsam genutzten Apache-2.0-Paketen für die Dokumenteditoren, den Datei-Host, Updates und Einstellungen. Dieses Repository enthält, was spezifisch für ViewRight ist: Ansichten, Styles, Texte und Konfiguration.

| Ordner | Inhalt |
|---|---|
| `src/` | Ansichten, Styles, Theme, Texte |
| `src-tauri/` | Rust-Backend, das Kommandozeilenwerkzeug und die Tauri-Konfiguration |
| `qa/` | Journey-Tests für die echte App |
| `functions/`, `workers/` | Kleine Cloudflare-Funktionen für Updates und die Warteliste |
| `legal/` | Datenschutzhinweis und Hinweise zu Drittanbietern |

## Sicherheit

Bitte melde Sicherheitslücken vertraulich; siehe [SECURITY.md](../../SECURITY.md).

## Lizenz

[Apache License 2.0](../../LICENSE); siehe auch [NOTICE](../../NOTICE). Mitgelieferte Komponenten von Drittanbietern behalten ihre eigenen Lizenzen, aufgeführt in [den Hinweisen zu Drittanbietern](../../legal/THIRD_PARTY_NOTICES.md). Der Name ViewRight und die ViewRight-Logos fallen nicht unter die Lizenz.

Entwickelt von [Orthic Labs](https://orthiclabs.com), einem Handelsnamen der Rotten Hand LLC.
