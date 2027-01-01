[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · Português (Brasil) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> Esta página é uma tradução. Se houver diferença em relação ao [README em inglês](../../README.md), vale a versão em inglês.

# ViewRight

**Uma janela. Todos os documentos.** Um app para desktop local-first que abre, edita e pesquisa Markdown, Word, PDF, HTML, imagens e arquivos de texto, no Windows e no macOS. Sem conta, sem nuvem.

![ViewRight: uma janela, todos os documentos](../../docs/launch/assets/viewright-banner.png)

[Site](https://viewright.cc) · [Download](https://viewright.cc/downloads/) · [Recursos em detalhes](../../docs/FEATURES.md) · [Changelog](../../CHANGELOG.md) · [Como contribuir](../../CONTRIBUTING.md)

> **Os downloads são mais antigos que este código-fonte e fazem menos.** Por exemplo, a [página de downloads](https://viewright.cc/downloads/) informa que PDF é somente leitura. A tabela abaixo descreve o código-fonte deste repositório, versão 0.1.167.

## O que ele abre

| Formato | O que você pode fazer |
|---|---|
| Markdown, MDX | Ler como uma página diagramada; editar direto na página ou no código-fonte |
| Word (DOCX) | Ler e editar, com comentários, alterações controladas, cabeçalhos e rodapés visíveis (a edição é experimental) |
| PDF | Editar o texto existente, adicionar texto, destacar, desenhar à mão livre, carimbar, preencher formulários, assinar, reorganizar e extrair páginas, aplicar OCR em páginas digitalizadas |
| HTML | Visualização interativa ou sem scripts, edição por blocos, código-fonte |
| Imagens (PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, ICO, HEIC, TIFF) | Ver e percorrer as imagens de uma pasta; cortar, girar, ajustar, redimensionar, adicionar texto, exportar |
| Texto e código (TXT, JSON, YAML, CSV, logs, TS, Python, SQL e outros) | Editar como texto simples; tabelas para CSV, uma árvore para JSON, cores e recolhimento de blocos para código |
| Endereços web | Abrir uma página ou um servidor de desenvolvimento local em uma aba em sandbox |

## Destaques

- **Markdown que se lê como um documento.** Caixas de destaque, listas de etapas, comparações e FAQs são renderizadas como componentes. Tabelas, notas de rodapé, estrutura de tópicos, realce de código (Shiki), matemática (KaTeX) e diagramas (Mermaid). A página e o código-fonte podem ficar lado a lado.
- **Uma só barra de busca em tudo.** O mesmo atalho em todos os formatos, em todas as abas abertas e nos arquivos de texto de uma pasta.
- **Feito para vários arquivos ao mesmo tempo.** Abas, dois documentos lado a lado, arquivos e pastas fixados e restauração de sessão que recupera rascunhos não salvos.
- **Paleta de comandos** (Ctrl/Cmd+Shift+P), temas claro e escuro, nove cores de destaque.
- **Uma linha de comando.** `viewright-cli info <file>` descreve um arquivo, `viewright-cli open <file>` o abre no app, e `viewright-cli contract --json` descreve ambos os comandos para scripts e agentes.
- **Um download pequeno.** Feito com [Tauri](https://tauri.app), ele usa a web view do sistema (WebKit no macOS, WebView2 no Windows) em vez de embutir um navegador.

## O que ele ainda não faz

- PDF: sem refluxo de parágrafos, inserção de páginas, edição de imagens ou objetos vetoriais, nem composição de texto da direita para a esquerda ou em sistemas de escrita complexos.
- DOCX: arquivos complexos do mundo real precisam de mais testes antes que você possa confiar neles.
- Sem versão para Linux, iOS ou Android.

## Privacidade

Seus documentos ficam no seu computador. Não há conta, analytics nem telemetria. O app só consegue ler o que você abre ou escolhe; o lado em Rust verifica cada caminho. Um log de diagnóstico opcional fica no dispositivo e pode ser desativado nas Configurações.

O app usa a rede somente para:

- verificar atualizações, quando você pede (ou ao iniciar, se você ativar essa opção);
- conteúdo da web que você indica: Abrir URL, links que você segue a partir de um documento e recursos remotos no Markdown ou HTML que você abre (imagens remotas em Markdown ficam bloqueadas até você permitir);
- no Windows, baixar o WebView2 da Microsoft durante a instalação, se ele não estiver presente.

## Instalação

Baixe em [viewright.cc/downloads](https://viewright.cc/downloads/). A página informa a versão e o SHA-256 de cada instalador.

- **Windows:** instalador x64 para Windows 10 e 11, assinado.
- **macOS:** DMG, assinado e notarizado.

## Gratuito e de código aberto

O app é gratuito com todos os recursos, e todas as atualizações são gratuitas: sem chave de licença, período de teste, recursos bloqueados nem conta.

## Como compilar a partir do código-fonte

**Um clone limpo ainda não compila:** algumas das versões do [RightKit](https://github.com/bogusyogi/rightkit) que ele fixa não foram publicadas. [state.md](../../state.md) diz o que falta.

Você precisa do Node.js, do pnpm 12.29 ou mais recente, do toolchain do Rust indicado em `rust-toolchain.toml`, dos [pré-requisitos do Tauri](https://tauri.app/start/prerequisites/) para o seu sistema e do `gate`, a ferramenta de build do [RustRight](https://github.com/bogusyogi/rustright).

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

O comportamento é testado por jornadas, testes de ponta a ponta que operam o app real; veja [docs/TESTING.md](../../docs/TESTING.md).

## Como ele é organizado

O app é React e TypeScript sobre um backend em Rust. A maior parte da lógica está no [RightKit](https://github.com/bogusyogi/rightkit), pacotes compartilhados sob Apache-2.0 para os editores de documentos, o host de arquivos, as atualizações e as configurações. Este repositório contém o que é específico do ViewRight: telas, estilos, textos e configuração.

| Pasta | O que contém |
|---|---|
| `src/` | Telas, estilos, tema, textos |
| `src-tauri/` | Backend em Rust, a ferramenta de linha de comando e a configuração do Tauri |
| `qa/` | Testes de jornada do app real |
| `functions/`, `workers/` | Pequenas funções da Cloudflare para as atualizações e a lista de espera |
| `legal/` | Aviso de privacidade e avisos de terceiros |

## Segurança

Relate vulnerabilidades de forma privada, por favor; veja [SECURITY.md](../../SECURITY.md).

## Licença

[Apache License 2.0](../../LICENSE); veja também [NOTICE](../../NOTICE). Os componentes de terceiros incluídos mantêm as próprias licenças, listadas nos [avisos de terceiros](../../legal/THIRD_PARTY_NOTICES.md). O nome e os logotipos do ViewRight não são cobertos pela licença.

Feito pela [Orthic Labs](https://orthiclabs.com), nome fantasia da Rotten Hand LLC.
