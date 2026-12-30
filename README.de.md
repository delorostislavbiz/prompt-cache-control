# prompt-cache-control: Cache-Anzeige mit Warmhalten im Hintergrund

[English](README.md) · [Українська](README.uk.md) · **Deutsch** · [Русский](README.ru.md)

Ein Mod für Claude Code. Er zeigt über der Eingabezeile, wie lange der Cache des Gesprächs noch lebt, und verlängert ihn, während Sie weg sind.

Wozu das gut ist: Claude Code hält Ihr Gespräch in einem Cache. Im Abo lebt der Cache eine Stunde nach der letzten Anfrage. Kommen Sie später zurück, wird das ganze Gespräch neu in den Cache geschrieben. Das kostet deutlich mehr, als es aus dem Cache zu lesen.

> **Das Warmhalten verbraucht Ihr Abo-Limit oder Geld und ist gleich nach der Installation eingeschaltet.** Jede Anfrage zum Warmhalten liest das ganze Gespräch aus dem Cache. Das lohnt sich nur, wenn Sie zu diesem Gespräch zurückkehren. Schließen Sie Tabs, die Sie nicht mehr brauchen, oder schalten Sie das Warmhalten dort aus.

## Installation

Geben Sie in Claude Code im Terminal ein:

```
/plugin install prompt-cache-control --marketplace delorostislavbiz/prompt-cache-control
```

Sie brauchen Claude Code 2.1.287 oder neuer. Ist der ursprüngliche Mod mit demselben Namen installiert, entfernen Sie ihn zuerst.

## So funktioniert das Warmhalten

- Kurz bevor ein Stunden-Cache abläuft, wiederholt der Mod die letzte Anfrage des Gesprächs außerhalb des Chats und bittet um eine Antwort mit einem Wort. Der Countdown beginnt von vorn.
- Im Chat und im Gesprächsverlauf erscheint nichts.
- Ihre Nachricht setzt den Zähler zurück. Ist die Höchstzahl in Folge erreicht, hört der Mod auf.
- In einem wieder geöffneten Gespräch beginnt das Warmhalten nach Ihrer ersten Nachricht.
- Mit einem 5-Minuten-Cache (API-Schlüssel, Cloud-Anbieter, Zahlung mit Guthaben) funktioniert es nicht.

Geben Sie `/cache` ein: Die Schaltflächen stehen oben im Fenster. Esc schließt es.

| Zeile | Einstellung | Standard | Gilt für |
| --- | --- | --- | --- |
| In allen Tabs | `warm` | ein | alle Tabs |
| In diesem Tab | — | ein | nur diesen Tab |
| Höchstens in Folge | `warmMax` | 16 | alle Tabs |
| Zeit vor Ablauf | `warmBeforeSeconds` | 300 Sekunden | alle Tabs |
| Gespräche ab | `warmMinTokens` | 100.000 Tokens | alle Tabs |
| Sprache | `language` | `auto` | alle Tabs |

`auto` übernimmt die Einstellung `language` von Claude Code. Der Mod spricht Englisch, Ukrainisch, Deutsch und Russisch, bei jeder anderen Sprache zeigt er Englisch. Den Text der Hintergrundanfrage ändert die Einstellung `warmText` in `/config`.

## Was ein Test gezeigt hat

Ein Gespräch mit Opus 5.6 blieb 11,5 Stunden ohne Nachricht. Der Mod schickte 13 Anfragen zum Warmhalten, alle 50 Minuten eine. Die nächste Nachricht las 216.579 Tokens aus dem Cache und schrieb 72. Nach API-Preisen kosteten die 13 Anfragen etwa so viel wie 141.000 normale Eingabe-Tokens. Das Gespräch neu zu schreiben hätte etwa so viel wie 432.000 gekostet. Wie das auf das Abo-Limit angerechnet wird, ist nicht bekannt.

Getestet nur im Terminal unter Windows 11.

## Herkunft

Dies ist eine geänderte Version des Mods [prompt-cache-control](https://github.com/davila7/claude-code-templates/tree/main/cli-tool/components/mods/observability/prompt-cache-control) aus dem Projekt claude-code-templates von Daniel (San) Ávila, MIT-Lizenz. Der Lizenztext steht in der Datei `LICENSE`.

Was geändert wurde:
- Warmhalten des Caches im Hintergrund;
- Schaltflächen für die Einstellungen und zum Schließen im Fenster `/cache`;
- Messwerte bleiben erhalten, wenn Sie eine Einstellung ändern, das Gespräch verzweigen oder wieder öffnen;
- unter Windows findet der Mod den Benutzerordner auch ohne die Variable `HOME`;
- Oberfläche in vier Sprachen.

Die genaue Beschreibung der Anzeige gibt es [auf Englisch](README.md#the-meter).
