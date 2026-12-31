# Draaiboek voor een grote quizavond

Voor een avond met 10 tot 30 vrienden op telefoons, één tv en één laptop. Het is een controlelijst voor de host en de beheerder: lees hem de dag ervoor door en werk hem op de avond zelf af. Achtergrond: [monitoring](monitoring.md), [architectuur](architecture.md) en de [pilot-checklist](../pilot/PILOT-CHECKLIST.md).

Een proef met 30 spelers gaf geen verloren, dubbele of foute antwoorden en de roomstatus overleeft een herstart van de API. De risico's zitten vooral in de randen: tijdsdruk op de laatste seconden, trage netwerken en een late wijziging.

## 1. Vriesbeleid

- **Laatste deploy: de dag ervoor vóór 17:00, of op de avond zelf uiterlijk 12:00.** Daarna: de rooktest (`deploy.yml` doet die), de proef met 3 telefoons uit §2 en noteer de release-SHA (`/release.txt` op de productiehost) als terugrolpunt.
- **Vanaf 12:00 tot na afloop: geen deploys, geen wijzigingen aan app-instellingen, geen opschalen of afschalen, geen wijzigingen in het beheer behalve het verhogen van limieten.** Een goedbedoelde late fix is de meest waarschijnlijke oorzaak van een storing.
- `deploy.yml` start alleen handmatig. Niemand drukt tijdens de avond op "Run workflow". Samengevoegde afhankelijkheids-PR's leiden niet tot een deploy.
- De back-up draait elke nacht om 03:15, niet tijdens de quiz.
- Logniveau: `Microsoft.AspNetCore` staat standaard op Warning; zet het niet terug op Information.

## 2. Checklist vooraf (18:00 of eerder, ongeveer 20 minuten)

1. `GET <prod>/health/ready` geeft "Ready" en `/release.txt` is de SHA die je verwacht.
2. De host meldt zich **vers** aan op de laptop die op de avond wordt gebruikt, maakt de kamer in dat browserprofiel aan en houdt hem open. Laptop aan de lader, slaapstand uit ("nooit" op netstroom), meldingen uit, tv zonder slaapstand. Houd een tweede, al aangemeld apparaat achter de hand (twee hosttabbladen zijn veilig).
3. Beheer, tabblad Systeem: geen pauzeschakelaars aan (`pauseRooms`, `pauseJoining`, `pauseMiniGames`, `miniGamesOff`), geen oude limietoverrides, `maxPlayers` minstens 35, tellers voor 5xx en 429 op 0. Zet `rate.vote` en `rate.join` op 1000: 30 telefoons delen één Wi-Fi-adres en de limieten gelden per IP.
4. Verwijder oude testkamers.
5. Proef met 3 telefoons (een iPhone met Safari, een Android met Chrome, een op 4G) en de tv: meedoen met een gewone naam, een emoji-naam en een naam van 24 tekens; een dubbele naam; een meerkeuzevraag, een open vraag, een ranglijst en een minigame; een vraag met timer om te zien hoe die eindigt; kijk daarna naar de tellers in Systeem.
6. **Repeteer één keer op de echte tv**, met de laptop erop aangesloten.
7. Reservenetwerk: hotspot van een telefoon voor de laptop; vertel gasten dat 4G ook werkt.
8. Zet het Azure-portaal (CPU, geheugen, Http 5xx, responstijd van de web-app) op een tweede apparaat en houd de [pilot-checklist](../pilot/PILOT-CHECKLIST.md) bij de hand.
9. Kondig aan vóór de start: open de link in Safari of Chrome (niet in WhatsApp of Instagram), laat de pagina openstaan, veeg niet terug, en kies een bijnaam als de naam al bezet is.

## 3. Inhoud van de quiz (voorkomt problemen op tv en telefoon)

- Hooguit **4 antwoorden** van hooguit **40 tekens** per vraag; vragen van hooguit **2 regels**.
- Onthulstijl **`bars`**. Geen stijlvoorinstellingen en niet `surprise`.
- Audio, video en YouTube-vragen: gebruik een **laptop met muis op de HDMI-kabel**. Het afspelen van media op de tv heeft een aanwijzer nodig en een Chromecast kan geen media starten.
- Timers van **minstens 30 seconden**, of zonder timer en handmatig sluiten met "Stemmen sluiten". Reken niet op de laatste twee seconden: een antwoord krijgt een seconde coulance na het einde van de timer, maar een trage verbinding kan dat overschrijden. Geef bij klachten over "te laat" de punten met de hand (bonus toekennen).
- Kies een gezicht van een maat in plaats van een selfie: foto's maken elke kamerlezing een stuk zwaarder.

## 4. Als iets stukgaat

| Symptoom | Wat te doen |
|---|---|
| "Verbinding wordt hersteld…" op alle schermen (API-herstart, deploy, trage opslag) | Niets aanraken, de tv niet herladen. Wacht 10 tot 60 seconden: de clients herstellen zelf (getest tot 45 s) en de status blijft behouden. Na meer dan 60 s: controleer `/health/ready` en het portaal; herstart de app alleen als laatste redmiddel (de status blijft). |
| Een paar telefoons zonder verbinding of met een verouderd scherm | Wisselen tussen Wi-Fi en 4G en de link opnieuw openen in dezelfde browser; het token zit in de browser, dus de speler blijft dezelfde. |
| Speler kan niet meedoen ("naam bezet") omdat de sessie weg is | De host kiest "Verwijder speler" bij de spookspeler; daarna doet de speler opnieuw mee (de eerdere punten zijn weg, zeg dat erbij) of kiest een bijnaam. |
| Minder antwoorden dan spelers bij sluiten | Wacht tot de teller gelijk is aan het aantal aanwezige spelers, of sluit handmatig. |
| "Te veel verzoeken" (429) | Beheer, limieten: verhoog `rate.vote` en `rate.join` (direct actief, geen deploy). |
| Hostlaptop valt uit of slaapt | Open `/?host=CODE` op het tweede, al aangemelde apparaat. Een host die 60 s offline was, is in ongeveer 1 s weer bij. |
| Tv valt weg | Opnieuw koppelen, of open de schermlink op een andere laptop (koppellimiet 12 per minuut per IP), of ga door met alleen telefoons. |
| Alles is traag (responstijd-alarm, CPU boven 70%) | Sluit handmatig, sla minigames over (`pauseMiniGames`), pauzeer 1 tot 2 minuten tussen rondes. Opschalen naar B2 alleen tussen rondes en alleen als de app anders instort. |
| Een slechte release ontdekt | Niet deployen tijdens de quiz tenzij de app dood is; zet daarna de vorige SHA terug via `deploy.yml`. |
| Totale storing | Terugvaloptie uit de [pilot-checklist](../pilot/PILOT-CHECKLIST.md): alleen telefoons, een HDMI-laptop of een ronde op papier. Maak de avond af en los het de volgende dag op. |

## 5. Waar je op let tijdens de avond

- De Azure Monitor-alarmen ([monitoring](monitoring.md)): healthcheck, 5xx vanaf 20, beschikbaarheid van opslag, trage antwoorden boven 5 s, CPU boven 90% en geheugen boven 90%. Ze kijken elke 5 minuten over een venster van 15 minuten en zijn dus traag: kijk zelf naar de grafieken.
- `uptime.yml` elke 15 minuten vanuit GitHub Actions: `/health/ready`, `/api/site`, `/`, `/health/mail` en een certificaat dat minstens 14 dagen geldig is.
- Beheer, Systeem: tellers voor verzoeken, 5xx, 429 en verbindingen. Vroege signalen: elke 429, elke 5xx, of meer dan 40 verbindingen bij 30 spelers.
- Eigen vroege waarschuwing: responstijd boven 2 s of CPU boven 70% in het portaal.
