# Makros

Persönliche Web-App zum Tracken von Kalorien und Makros (Eiweiß, Kohlenhydrate, Fett) über mehrere Mahlzeiten am Tag.

- Barcode-Scan mit der iPhone-Kamera, Produktdaten von [Open Food Facts](https://world.openfoodfacts.org)
- Foto-Schätzung von kcal und Makros mit Claude (eigener API-Schlüssel, nur lokal gespeichert)
- Manuelle Eingabe, Liste „Zuletzt“ für schnelles Wiederholen
- Tagesziele, Tagesübersicht, Blättern durch vergangene Tage
- Alle Daten bleiben lokal auf dem Gerät; Backup per Export/Import (JSON)
- Funktioniert offline (Service Worker), installierbar über „Zum Home-Bildschirm“

Reines HTML/CSS/JavaScript ohne Build-Schritt. Barcode-Bibliothek: [html5-qrcode](https://github.com/mebjas/html5-qrcode) (Apache-2.0, in `lib/`).
