[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · Français · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> Cette page est une traduction. En cas de différence avec le [README en anglais](../../README.md), c’est la version anglaise qui est à jour.

# ViewRight

**Une seule fenêtre. Tous vos documents.** Une application de bureau local-first qui ouvre et modifie les fichiers Markdown, Word, PDF, HTML, les images et les fichiers texte, et y fait des recherches, sous Windows et macOS. Sans compte, sans cloud.

![ViewRight : une seule fenêtre, tous vos documents](../../docs/launch/assets/viewright-banner.png)

[Site web](https://viewright.cc) · [Téléchargement](https://viewright.cc/downloads/) · [Fonctionnalités en détail](../../docs/FEATURES.md) · [Journal des modifications](../../CHANGELOG.md) · [Contribuer](../../CONTRIBUTING.md)

> **Les versions à télécharger sont plus anciennes que ce code source et en font moins.** Par exemple, la [page de téléchargement](https://viewright.cc/downloads/) indique que les PDF sont en lecture seule. Le tableau ci-dessous décrit le code source présent ici, version 0.1.167.

## Ce que l’application ouvre

| Format | Ce que vous pouvez faire |
|---|---|
| Markdown, MDX | Lire le document comme une page mise en forme ; le modifier sur place ou dans la source |
| Word (DOCX) | Lire et modifier, avec affichage des commentaires, du suivi des modifications, des en-têtes et des pieds de page (la modification est expérimentale) |
| PDF | Modifier le texte existant, ajouter du texte, surligner, dessiner à main levée, tamponner, remplir des formulaires, signer, réorganiser et extraire des pages, appliquer l’OCR aux pages numérisées |
| HTML | Aperçu interactif ou sans scripts, modification par blocs, source |
| Images (PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, ICO, HEIC, TIFF) | Afficher et parcourir les images d’un dossier ; recadrer, faire pivoter, régler, redimensionner, ajouter du texte, exporter |
| Texte et code (TXT, JSON, YAML, CSV, journaux, TS, Python, SQL et autres) | Modifier en texte brut ; tableaux pour le CSV, arborescence pour le JSON, coloration et repliage pour le code |
| Adresses web | Ouvrir une page ou un serveur de développement local dans un onglet isolé (sandbox) |

## Points forts

- **Du Markdown qui se lit comme un document.** Les encadrés, listes d’étapes, comparaisons et FAQ s’affichent sous forme de composants. Tableaux, notes de bas de page, plan, coloration syntaxique (Shiki), formules mathématiques (KaTeX) et diagrammes (Mermaid). La page et la source peuvent s’afficher côte à côte.
- **Une seule barre de recherche partout.** Le même raccourci dans tous les formats, dans tous les onglets ouverts et dans les fichiers texte d’un dossier.
- **Conçue pour travailler sur plusieurs fichiers à la fois.** Onglets, deux documents côte à côte, fichiers et dossiers épinglés, et restauration de session qui récupère les brouillons non enregistrés.
- **Palette de commandes** (Ctrl/Cmd+Maj+P), thèmes clair et sombre, neuf couleurs d’accentuation.
- **Une ligne de commande.** `viewright-cli info <file>` décrit un fichier, `viewright-cli open <file>` l’ouvre dans l’application, et `viewright-cli contract --json` décrit ces deux commandes à l’intention des scripts et des agents.
- **Un téléchargement léger.** L’application est construite avec [Tauri](https://tauri.app) : elle utilise donc la vue web du système (WebKit sous macOS, WebView2 sous Windows) au lieu d’embarquer un navigateur.

## Ce que l’application ne fait pas encore

- PDF : pas de recomposition des paragraphes, d’insertion de pages, de modification des images ou des objets vectoriels, ni de façonnage du texte (text shaping) pour les écritures de droite à gauche et les écritures complexes.
- DOCX : les fichiers réels complexes demandent davantage de tests avant que vous puissiez vous y fier.
- Pas de version pour Linux, iOS ou Android.

## Confidentialité

Vos documents restent sur votre ordinateur. Il n’y a ni compte, ni outil d’analyse d’audience, ni télémétrie. L’application ne peut lire que ce que vous ouvrez ou choisissez ; la partie Rust vérifie chaque chemin. Un journal de diagnostic facultatif reste sur l’appareil et peut être désactivé dans les paramètres.

L’application n’utilise le réseau que pour :

- la recherche de mises à jour, quand vous la demandez (ou au lancement si vous activez cette option) ;
- le contenu web vers lequel vous la dirigez : l’ouverture d’une URL, les liens que vous suivez depuis un document et les ressources distantes des fichiers Markdown ou HTML que vous ouvrez (les images distantes dans le Markdown restent bloquées tant que vous ne les autorisez pas) ;
- sous Windows, le téléchargement de WebView2 de Microsoft pendant l’installation s’il est absent.

## Installation

Téléchargez l’application depuis [viewright.cc/downloads](https://viewright.cc/downloads/). La page indique la version et l’empreinte SHA-256 de chaque programme d’installation.

- **Windows :** programme d’installation x64 pour Windows 10 et 11, signé.
- **macOS :** DMG, signé et notarié.

## Gratuit et open source

L’application est gratuite avec toutes ses fonctionnalités, et toutes les mises à jour sont gratuites : ni licence à acheter, ni période d’essai, ni fonctionnalité verrouillée, ni compte.

## Compiler depuis les sources

**Un clone propre ne compile pas encore :** certaines des versions de [RightKit](https://github.com/bogusyogi/rightkit) qu’il épingle ne sont pas publiées. [state.md](../../state.md) indique ce qu’il reste à faire.

Il vous faut Node.js, pnpm 12.29 ou plus récent, la chaîne d’outils Rust indiquée dans `rust-toolchain.toml`, les [prérequis de Tauri](https://tauri.app/start/prerequisites/) pour votre système et `gate`, l’outil de build de [RustRight](https://github.com/bogusyogi/rustright).

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

Le comportement est testé par des parcours, c’est-à-dire des tests de bout en bout qui pilotent la véritable application ; voir [docs/TESTING.md](../../docs/TESTING.md).

## Comment le projet est organisé

L’application est écrite en React et TypeScript, au-dessus d’un backend Rust. L’essentiel de la logique se trouve dans [RightKit](https://github.com/bogusyogi/rightkit), un ensemble de paquets partagés sous licence Apache-2.0 pour les éditeurs de documents, l’hôte de fichiers, les mises à jour et les paramètres. Ce dépôt contient ce qui est propre à ViewRight : écrans, styles, textes et configuration.

| Dossier | Contenu |
|---|---|
| `src/` | Écrans, styles, thème, textes |
| `src-tauri/` | Backend Rust, outil en ligne de commande et configuration de Tauri |
| `qa/` | Tests de parcours pour la véritable application |
| `functions/`, `workers/` | Petites fonctions Cloudflare pour les mises à jour et la liste d’attente |
| `legal/` | Avis de confidentialité et mentions relatives aux composants tiers |

## Sécurité

Merci de signaler les vulnérabilités en privé ; voir [SECURITY.md](../../SECURITY.md).

## Licence

[Apache License 2.0](../../LICENSE) ; voir aussi [NOTICE](../../NOTICE). Les composants tiers inclus conservent leurs propres licences, énumérées dans [les mentions relatives aux composants tiers](../../legal/THIRD_PARTY_NOTICES.md). Le nom et les logos de ViewRight ne sont pas couverts par la licence.

Créé par [Orthic Labs](https://orthiclabs.com), nom commercial de Rotten Hand LLC.
