# Übergabe — Projektpflege 2026-11-22

Kein Versionsstand, kein Release; geprüfter Arbeits-, Doku- und Online-Stand.

## Stand

- `main` = `origin/main` = `48cdbd8` („docs: Doku-Stand auf v1.0.43 angleichen“)
  vor der Pflege dieser Sitzung; Arbeitsbaum sauber.
- Quelle `xLoader.user.js`: `@version 1.0.43`, 178.364 Bytes, SHA-256
  `FEFDD396DC93C4243818DFF68CC217C15285C90B986EDC317FA6A95C7871D26F`.
- Online am 2026-11-22 geprüft:
  - GitHub-Rohdatei `main/xLoader.user.js` byteidentisch zur Quelle (gleicher Hash).
  - GitHub-Release `v1.0.43` vorhanden, kein Entwurf.
  - Greasy Fork 589456 liefert 1.0.43 (178.340 Bytes); nach Entfernung der
    GF-eigenen `@updateURL`/`@downloadURL`-Zeilen inhaltlich identisch.

## Bereinigung

- Am 2026-11-22 nach ausdrücklicher Freigabe gelöscht:
  - drei `_tmp_*`-Profilordner (15.346 Dateien, 2.700.914.373 Bytes, ~2,70 GB),
  - `Ausgabe/!old/` (126 Dateien, 90.378.397 Bytes),
  - Git-Stash `13d788b0…` (ältere v1.0.28-Arbeit).
- Vor der Löschung wurde ein SHA-256-Inventar aller `!old`-Dateien angelegt:
  `Ausgabe/!old-file-inventory-2026-11-22.txt`.
- Erhalten: aktuelle Archive v1.0.37-dev–v1.0.43, `verify-v1.0.42/`,
  Release-Notes, `ru-board_xloader_post.md`, `.reasonix/`, `.gitignore`.
- Im Projektstamm waren keine ungeschützten temporären Dateien, Build-Artefakte
  oder `.playwright-mcp/`-Reste vorhanden.

## Doku-Abgleich dieser Sitzung

- `README.md`: neueste Version in allen drei Sprachblöcken v1.0.43; Testlauf
  auf 2026-11-22 / Node.js 22.23.5 aktualisiert.
- `memory/FACT.md`: Stand-Zeile um Doku-Abgleich ergänzt; Testnachweis datiert.
- `memory/MEMORY.md`: Handover-Reihenfolge und „aktuell/historisch“-Labels
  korrigiert; diese Übergabe verlinkt, Übergabe 2026-11-01 als historisch markiert.
- `memory/CLEANUP_2026-10-21.md`: Prüfung 2026-11-22 und Online-Abgleich ergänzt.

## Prüfungen

- `node --check xLoader.user.js`: erfolgreich.
- Sechs Testdateien einzeln: **128/128 Subtests**, 0 Fehler
  (dom-media 11, fixes 16, download-flow 41, hardening 23,
  progressive-media 18, watchdog 19), Node.js 22.23.5.

## Offen

- Push: am 2026-11-22 nach Freigabe ausgeführt; lokaler Stand = `origin/main`.
- Kein Browser-/Tampermonkey-Lauf und keine Profiländerung in dieser Sitzung.
- `ru-board_xloader_post.md` nicht posten; Ziel-/Kontodaten vor Wiederverwendung
  prüfen.
