# Transactionele mail: transportadapter (R27)

Azure Communication Services (ACS) Email wordt per 2028-09-30 uitgefaseerd. Alle mail (uitnodigingen, accountmail, contactbevestigingen) loopt daarom via `IMailTransport` (`server/MailTransport.cs`). De outbox, retries, budget (`FRIENDSQUIZ_CONTACT_HOURLY_MAIL`, standaard 6 per uur), korte links en mailgezondheid (R08) weten niets van een provider.

## Contract

`SendAsync(MailMessage, CancellationToken)` geeft een `MailSendResult` terug en gooit niet bij providerproblemen:

- `Sent` met optioneel `ProviderMessageId`;
- `Transient` (opnieuw proberen kan zin hebben) of `Permanent`, met een vast `Reason`-woord: `auth`, `refused`, `throttled`, `provider` of `timeout`. `Diagnostic` bevat alleen statuscodes, nooit adressen of tekst.

`MailSendResult.ToError()` zet dit om naar dezelfde `GameError`-codes (`mail-*`) als voorheen, zodat outbox en gezondheidskaart ongewijzigd werken. `MailMessage.WaitForDelivery` vraagt om wachten op de eindstatus (alleen de uitnodigingsmail doet dat).

## Kiezen

`FRIENDSQUIZ_MAIL_TRANSPORT` (leeg = `acs`, het bestaande gedrag):

| Waarde | Gedrag |
| --- | --- |
| `acs` | Azure Communication Services Email (`server/AcsMailTransport.cs`). Vereist `FRIENDSQUIZ_EMAIL_ENDPOINT`, `FRIENDSQUIZ_EMAIL_SENDER`, `FRIENDSQUIZ_PUBLIC_ORIGIN`. |
| `log` | Schrijft alleen onderwerp en ontvangerdomein naar de console en meldt succes. Alleen `FRIENDSQUIZ_PUBLIC_ORIGIN` nodig. Voor ontwikkeling. |
| `noop` | Accepteert en negeert alles. |

Een onbekende waarde laat de server bij het starten falen. `log` en `noop` versturen geen echte mail; gebruik ze niet in productie. De mailgezondheidskaart (`/api/host/admin/mail-health`) toont het actieve transport in `transport`.

## Een provider toevoegen

1. Maak één klasse `XMailTransport : IMailTransport` in `server/` (bijvoorbeeld met `HttpClient` tegen de provider-API, zonder nieuwe pakketten indien mogelijk). Vertaal providerfouten naar `Transient`/`Permanent` met een `Reason`-woord; 429 is `throttled`, 401/403 `auth`.
2. Voeg de naam toe aan `MailTransports` (`Select`) en maak hem aan in de `InvitationEmail`-constructor.
3. Breid `tests/engine/MailTransportChecks.cs` uit met de vertaling van providerfouten.

## Besluiten van de eigenaar (nog open)

- Welke provider (bijv. SMTP-relay, Amazon SES, Postmark, Resend of een EU-provider), inclusief verwerkersovereenkomst en dataresidentie.
- Verzenddomein: SPF, DKIM en DMARC opnieuw instellen voor de nieuwe provider en afzender.
- Secrets/identiteit voor de provider in de App Service-instellingen.
- Limieten van de provider t.o.v. het budget van 6 mails per uur.
- Moment van omschakelen: ruim vóór 2028-09-30, eerst proefmail naar eigen adres, dan `FRIENDSQUIZ_MAIL_TRANSPORT` wisselen; terugdraaien is dezelfde instelling terugzetten.
