# Changelog

All notable ViewRight release changes are recorded here. The project follows the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) structure and uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html) for release numbers.

## Unreleased

### Changed

- SQLite persistence now applies WAL, NORMAL durability, a five-second busy
  timeout, a 64 MB journal backstop, and memory-backed temporary work as one
  checked contract. Pragma failures are logged and returned instead of being
  silently discarded.

### Operations

- Development and macOS/Windows packaging entry points now use the shared build
  guard to reap orphaned processes, avoid competing Rust builds, and reclaim
  stale Cargo cache.

## 0.1.17

### Added

- PDF links are clickable through the annotation layer (`f725f63`).

### Fixed

- Windows updater relaunch reliability, macOS Finder open-event routing, and
  paid-entitlement migration across updates.

### Performance

- Expensive PDF pages stay rendered across scroll-out (`8111b38`).

## 0.1.6

### Added

- Local-first editing and viewing across Markdown, text/code files, HTML, DOCX, images, and PDF.
- Session restore, brokered binary streams, shared Find, and paid updater access.

### Security

- PathBroker authorization for local file access and opaque-origin HTML/MDX preview sandboxes.
