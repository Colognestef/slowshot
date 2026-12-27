# Slowshot – Einwegkamera als Web-App

Kein Build, keine Abhängigkeiten: den Ordner auf einen beliebigen https-Host legen, fertig.

- Lokal am Rechner: `npx serve .` (Kamera geht nur über `localhost` oder https)
- Schnelltest: `?schnell` an die Adresse hängen, dann braucht das Labor nur 10 Sekunden
- `app.js` Ablauf und Oberfläche, `film.js` Filmlook, `db.js` Speicher, `works.js` sichtbares Innenleben, `sound.js` Geräusche, `sw.js` Offline-Betrieb

Der Party-Modus braucht den Server in `server/` (Anleitung dort). Ohne Adresse in `config.js` bleibt er ausgeblendet. QR-Codes: `qr.js` von Kazuhiko Arase, MIT-Lizenz.

Schriften: Racing Sans One, Familjen Grotesk, DSEG7 (alle SIL Open Font License).
