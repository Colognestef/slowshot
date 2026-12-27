# Party-Server

Ein Cloudflare Worker. Jede Party ist ein eigenes Durable Object mit SQLite-Datenbank in der EU; dort liegen Bilder, Namen und Zähler. Ein eigener Fotospeicher ist nicht nötig, der kostenlose Tarif reicht.

- Vor dem Freischalttermin gibt der Server keine Bilder heraus, auch nicht an den Gastgeber.
- 30 Tage nach dem Termin löscht sich eine Party selbst.
- Höchstens 24 Bilder pro Gast, 100 Gäste pro Party.

## Einrichten
1. Cloudflare-Dashboard: Workers & Pages → Create → dieses GitHub-Repository verbinden. Name `slowshot-party`, Deploy command `npx wrangler deploy`. Die Konfiguration steht in `wrangler.jsonc` im Hauptverzeichnis.
2. Settings → Variables and Secrets: Secret `HOST_PASSWORD` mit mindestens 12 Zeichen anlegen.
3. Die Adresse (`https://slowshot-party.….workers.dev`) in `config.js` bei `SERVER` eintragen.

## Testen
Im Hauptverzeichnis `.dev.vars` anlegen (wird nicht eingecheckt):

    HOST_PASSWORD=nur-zum-testen-123
    LOCAL=1
    QUICK_MS=4000
    ALLOWED_ORIGIN=http://localhost:8123

Dann in `server`: `npm install`, `npm run dev` und in einem zweiten Fenster `QUICK=1 npm test`.
