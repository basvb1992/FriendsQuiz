import { spanishErrors } from './spanishErrors';

export type Language = 'nl' | 'en' | 'es';
import { opensApp } from './appParameters';

// The public home page exists in three languages: / (Dutch, or the stored choice), /en/ and /es/. The language in the URL wins over
// the stored choice; the prerender sets a fake location to get the same module state per language.
// The occasion pages (/vriendenavond/, /en/game-night/, /es/noche-de-amigos/) are language routes as well.
const routeMatch = typeof location === 'undefined' ? null : /^\/(?:(en|es)(?:\/(?:game-night|noche-de-amigos))?|(vriendenavond))\/?$/i.exec(location.pathname);
const routeCode = routeMatch ? (routeMatch[2] ? 'nl' : routeMatch[1].toLowerCase()) as Language : null;
export const publicRoute = (code: Language) => code === 'nl' ? '/' : `/${code}/`;
const onPublicHome = () => /^\/(?:(?:en|es)\/?)?$/i.test(location.pathname) && !opensApp(location.search);
// On other URLs, ?lang=nl|en|es (for links shared in one language) also wins over the stored choice, and is remembered.
const queryLanguage = typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('lang') ?? '').toLowerCase();
const queryCode = ['nl', 'en', 'es'].includes(queryLanguage) && !routeCode ? queryLanguage as Language : null;
if (queryCode) {
  try { localStorage.setItem('friendsquiz:language', queryCode); }
  catch (error) { console.warn('Could not save the language preference.', error); }
}
const savedLanguage = typeof window === 'undefined' ? null : localStorage.getItem('friendsquiz:language');
const personalLanguage: Language = routeCode ?? queryCode ?? (savedLanguage === 'en' || savedLanguage === 'es' ? savedLanguage : 'nl');
export let language: Language = personalLanguage;
export let english = language === 'en';
export let spanish = language === 'es';
export let locale = language === 'es' ? 'es-ES' : language === 'en' ? 'en-GB' : 'nl-NL';
export const tr = (dutch: string, translated: string, spanishTranslation: string) =>
  spanish ? spanishTranslation : english ? translated : dutch;

export function setScreenLanguage(value?: Language | null) {
  language = value === 'en' || value === 'es' || value === 'nl' ? value : personalLanguage;
  english = language === 'en';
  spanish = language === 'es';
  locale = spanish ? 'es-ES' : english ? 'en-GB' : 'nl-NL';
  document.documentElement.lang = language;
}

export function switchLanguage(next: Language = language === 'nl' ? 'en' : language === 'en' ? 'es' : 'nl') {
  localStorage.setItem('friendsquiz:language', next);
  // A ?lang= in the address would override the new choice, so it goes.
  const url = new URL(location.href);
  const forced = url.searchParams.has('lang');
  url.searchParams.delete('lang');
  const search = forced ? url.search : location.search;
  // On the public home page the language is a route; app screens and rooms keep the stored choice and reload.
  if (onPublicHome() && location.pathname !== publicRoute(next)) location.assign(`${publicRoute(next)}${search}${location.hash}`);
  else if (forced) location.replace(`${location.pathname}${search}${location.hash}`);
  else location.reload();
}

/** Visiting /en/ or /es/ is a language choice too, so the app links on that page open in the same language. */
export function rememberRouteLanguage() {
  if (!routeCode) return;
  try { localStorage.setItem('friendsquiz:language', routeCode); }
  catch (error) { console.warn('Could not save the language preference.', error); }
}

export const avatars: Record<string, string> = {
  star: '★', spark: '✦', bolt: 'ϟ', heart: '♥', moon: '☾', sun: '☀', crown: '♛',
};

const errors: Record<string, string> = {
  'Bevestig eerst je e-mailadres via de link in je e-mail.': 'First confirm your email address using the link in your email.',
  'Het e-mailadres moet eerst bevestigd worden.': 'The email address must be verified first.',
  'Aanmelden is tijdelijk niet beschikbaar: e-mail is niet ingesteld.': 'Sign-up is temporarily unavailable: email is not configured.',
  'De aanvraag is gewijzigd. Probeer de bevestiging opnieuw.': 'The request has changed. Try confirming again.',
  'Er is geen e-mailadres dat nog bevestigd moet worden.': 'There is no email address awaiting verification.',
  'Er zijn al drie bevestigingen aangevraagd. Neem contact op met de beheerder.': 'Three confirmations have already been requested. Contact the administrator.',
  'Wacht een uur voordat je opnieuw een bevestigingsmail aanvraagt.': 'Wait one hour before requesting another confirmation email.',
  'De aanvraag is gewijzigd. Probeer het opnieuw.': 'The request has changed. Try again.',
  'De e-mailstatus is gewijzigd. De mailwachtrij controleert dit opnieuw.': 'The email status has changed. The mail queue will check again.',
  'Alleen een mislukte goedkeuringsmail kan opnieuw worden aangevraagd.': 'Only a failed approval email can be requested again.',
  'De e-mailstatus is gewijzigd. Vernieuw de lijst.': 'The email status has changed. Refresh the list.',
  'Kies voor een muziekfragment een starttijd van 0 tot 7200 seconden en audio of YouTube.': 'For a music fragment, choose a start time from 0 to 7200 seconds and audio or YouTube.',
  'Gebruik YouTube of een direct audiobestand waarvoor je toestemming hebt; Spotify-fragmenten worden niet ondersteund.': 'Use YouTube or a direct audio file you have permission to play; Spotify fragments are not supported.',
  'De vraag is veranderd. Open de huidige vraag opnieuw.': 'The question has changed. Open the current question again.',
  'Kies de tv of dit apparaat voor het muziekfragment.': 'Choose the TV or this device for the music fragment.',
  'Kies een geldige taal.': 'Choose a valid language.',
  'Kies een geldige sfeer voor het borrelspel.': 'Choose a valid mood for the social quiz.',
  'Die toegangscode klopt niet. Vraag een nieuwe aan.': 'That access code is not right. Ask for a new one.',
  'Meld je aan als quizmaster.': 'Sign in as the quizmaster.',
  'Kamer niet gevonden.': 'Room not found.',
  'Quiz niet gevonden.': 'Quiz not found.',
  'Ongeldige sessiesleutel.': 'This session is no longer valid.',
  'Je bent uit de kamer verwijderd.': 'You were removed from the room.',
  'Net te laat voor deze vraag. Vanaf de volgende doe je mee!': 'Just too late for this question. You join from the next one!',
  'Deze kamer is vol.': 'This room is full.',
  'Die naam is al bezet. Kies een bijnaam.': 'That name is taken. Pick a nickname.',
  'Die naam is al bezet. Ben jij dit al? Open de link in dezelfde browser als eerst, of kies een bijnaam (bijvoorbeeld Anna2).':
    'That name is taken. Is that you? Open the link in the same browser as before, or pick a nickname (for example Anna2).',
  'Deze quiz is afgelopen.': 'This quiz is over.',
  'Gebruik een naam van 1 tot 24 tekens.': 'Use a name of 1 to 24 characters.',
  'Kies een geldige speler.': 'Choose a valid player.',
  'Stemmen is niet meer mogelijk.': 'Voting is closed.',
  'Je kunt vanaf de volgende vraag stemmen.': 'You can vote starting with the next question.',
  'Je hebt al gestemd.': 'You have already voted.',
  'Kies een geldig antwoord.': 'Choose a valid answer.',
  'Kies een geldige antwoordweergave.': 'Choose a valid answer display.',
  'Kies een geldige onthulanimatie.': 'Choose a valid reveal animation.',
  'Kies geldige wachtmuziek.': 'Choose valid lobby music.',
  'Gebruik een directe openbare HTTPS-audiolink voor de wachtmuziek.': 'Use a direct public HTTPS audio link for lobby music.',
  'De tv-code is onjuist, verlopen of al gebruikt.': 'The TV code is incorrect, expired, or already used.',
  'Het tv-verzoek is ongeldig of verlopen. Maak een nieuwe QR-code op de tv.': 'The TV request is invalid or expired. Generate a fresh QR code on the TV.',
  'Alleen spelers kunnen een team kiezen.': 'Only players can choose a team.',
  'Teams staan vast zodra de quiz begint.': 'Teams are locked once the quiz starts.',
  'Kies een bestaand team.': 'Choose an existing team.',
  'Gebruik teamnamen van 1 tot 24 tekens.': 'Use team names of 1 to 24 characters.',
  'Gebruik twee tot zes unieke teamnamen, of laat de teams leeg.': 'Use two to six unique team names, or leave the teams blank.',
  'Je joker is niet beschikbaar.': 'Your joker is not available.',
  'Voeg maximaal zes herinneringsfoto’s toe per quiz.': 'Add up to six memory photos per quiz.',
  'Voeg een geldige herinneringsfoto toe.': 'Add a valid memory photo.',
  'Zet elk antwoord precies één keer in de volgorde.': 'Put each answer in the order exactly once.',
  'Zet elk onderdeel precies één keer in de volgorde.': 'Put each item in the order exactly once.',
  "Gebruik één bedrag van 1 tot 500 hele euro's.": 'Use one whole-euro amount from 1 to 500.',
  'Voeg 3 tot 6 antwoorden in de juiste volgorde toe.': 'Add 3 to 6 answers in the correct order.',
  'Voeg voor een peiling 2 tot 12 eigen antwoorden toe.': 'Add 2 to 12 custom answers for a poll.',
  'Gebruik een openbare HTTPS-link voor de media.': 'Use a public HTTPS link for the media.',
  'Gebruik een geldige HTTPS-link naar een YouTube-video.': 'Use a valid HTTPS link to a YouTube video.',
  'Beschrijf de media in maximaal 180 tekens.': 'Describe the media in up to 180 characters.',
  'Er zijn minstens twee spelers nodig.': 'At least two players are needed.',
  'Kies een geldige avatar of een kleine profielfoto zonder fotometadata.': 'Choose a valid avatar or a small profile photo without photo metadata.',
  'Er zijn minstens twee antwoorden nodig.': 'At least two answers are needed.',
  'Alleen spelers kunnen antwoorden insturen.': 'Only players can submit answers.',
  'Antwoorden insturen is gesloten.': 'Answer submissions are closed.',
  'Je kunt vanaf de volgende vraag meedoen.': 'You can participate starting with the next question.',
  'Je hebt al een antwoord ingestuurd.': 'You have already submitted an answer.',
  'Gebruik een antwoord van 1 tot 50 tekens.': 'Use an answer of 1 to 50 characters.',
  'Gebruik een uniek antwoord; maximaal 50 antwoorden zijn toegestaan.': 'Use a unique answer; at most 50 answers are allowed.',
  'Bij open antwoorden worden antwoorden door spelers voorgesteld.': 'For open questions, players suggest the answers.',
  'Bij zelfde antwoord typen spelers hun eigen antwoord; voeg geen antwoorden toe.': 'For same-answer questions, players type their own answer; do not add answers.',
  'Alleen een actief account kan worden hersteld.': 'Only an active account can be reset.',
  'Deze uitnodiging is ongeldig, verlopen of al gebruikt.': 'This invitation is invalid, expired or already used.',
  'Deze uitnodiging is niet meer beschikbaar.': 'This invitation is no longer available.',
  'Vul één geldig e-mailadres in.': 'Enter one valid email address.',
  'Verzenden via Azure is nog niet ingesteld.': 'Sending through Azure is not configured yet.',
  'Azure heeft de uitnodigingsmail niet geaccepteerd.': 'Azure did not accept the invitation email.',
  'Azure Email kon niet worden aangemeld.': 'Could not authenticate to Azure Email.',
  'Het verzenden van de uitnodigingsmail is niet bevestigd.': 'Sending the invitation email could not be confirmed.',
  'Trek de toegang in voordat je dit account verwijdert.': 'Revoke access before deleting this account.',
  'Kies een geldig Roundmates-sjabloon.': 'Choose a valid Roundmates template.',
  'Kies een minigame uit de bibliotheek.': 'Choose a mini-game from the library.',
  'Geef deze minigame minstens vijftien seconden.': 'Allow at least fifteen seconds for this mini-game.',
  'Gebruik de minigame zonder vraagantwoorden, media of vraagbonussen.': 'Use a mini-game without question answers, media or question bonuses.',
  'Een minigame hoort bij het minigame-type.': 'A mini-game belongs to the mini-game type.',
  'Deze spelactie is al verwerkt. Vernieuw de kamer.': 'This move was already processed. Refresh the room.',
  'Zet je joker in voordat je de minigame start.': 'Commit your joker before starting the mini-game.',
  'Gebruik een geldige spelactie.': 'Use a valid game action.',
  'De quizmaster heeft nieuwe deelnemers tijdelijk geblokkeerd. Vraag om de kamer te openen.': 'The quizmaster has temporarily blocked new participants. Ask them to open the room.',
  'Alleen spelers kunnen aangeven dat ze klaar zijn.': 'Only players can mark themselves ready.',
  'Je kunt alleen in de lobby aangeven dat je klaar bent.': 'You can only mark yourself ready in the lobby.',
  'Kies een bestaande gespreksstarter.': 'Choose an existing conversation starter.',
  'Geef aan of je klaar bent.': 'Indicate whether you are ready.',
  'Er zijn geen spelers voor de bonusfinale.': 'There are no eligible players for the bonus finale.',
  'Bevestig voor iedere speler de bonuspunten, ook nul punten.': 'Confirm bonus points for every player, including zero.',
  'De bonusfinale is niet actief.': 'The bonus finale is not active.',
  'Kies een speler die meedoet aan de bonusfinale.': 'Choose a player eligible for the bonus finale.',
  'Kies een geldig aantal bonuspunten.': 'Choose a valid number of bonus points.',
  'De bonuspunten voor deze speler zijn al bevestigd.': 'Bonus points for this player have already been confirmed.',
  'Kies voor de bonusfinale een maximum van 1 tot 10 punten.': 'Choose a bonus finale limit from 1 to 10 points.',
  'Gebruik een bonusopdracht van 1 tot 160 tekens.': 'Use a bonus task of 1 to 160 characters.',
  'Zet elke koffer precies één keer in de volgorde.': 'Put every suitcase in the order exactly once.',
  'Gebruik de stopknop.': 'Use the stop button.',
  'Bekijk eerst de optocht.': 'Study the parade first.',
  'Kies een bestaand vakje.': 'Choose an existing tile.',
  'Kies een dicht kaartje.': 'Choose a face-down card.',
  'Onthoud het paar; de kaartjes gaan zo dicht.': 'Remember the pair; the cards will turn over shortly.',
  'Kies een ander kaartje.': 'Choose a different card.',
  'Daar staat een muur.': 'There is a wall there.',
  'Alleen spelers kunnen deze minigame spelen.': 'Only players can play this mini-game.',
  'Deze minigame is niet actief.': 'This mini-game is not active.',
  'Gebruik een geldige startactie.': 'Use a valid start action.',
  'Deze minigame is al gestart. Vernieuw de kamer.': 'This mini-game was already started. Refresh the room.',
  'Start eerst de minigame.': 'Start the mini-game first.',
  'Speel deze minigame met de spelknoppen.': 'Use the game controls to play this mini-game.',
  'Geef de quiz een titel van maximaal 70 tekens.': 'Give the quiz a title of up to 70 characters.',
  'Geef de ronde een naam van maximaal 60 tekens.': 'Give the round a name of up to 60 characters.',
  'Voer een vraag van 1 tot 160 tekens in.': 'Enter a question of 1 to 160 characters.',
  'Voeg 2 tot 12 antwoorden toe, of gebruik spelersnamen.': 'Add 2 to 12 answers or use player names.',
  'Antwoorden moeten uniek zijn.': 'Answers must be unique.',
  'Publiceer de quiz voordat je hem speelt.': 'Publish the quiz before playing.',
  'Kies een geldig type feedback.': 'Choose a valid feedback type.',
  'Geef feedback een titel van 4 tot 100 tekens.': 'Give feedback a title of 4 to 100 characters.',
  'Beschrijf je feedback in 10 tot 1500 tekens.': 'Describe your feedback in 10 to 1500 characters.',
  'Kies een geldige feedbackstatus.': 'Choose a valid feedback status.',
  'Feedback niet gevonden.': 'Feedback not found.',
  'Deze feedback is gewijzigd. Vernieuw de lijst en probeer het opnieuw.': 'This feedback has changed. Refresh the list and try again.',
  'Actieve quizmaster niet gevonden.': 'Active quizmaster not found.',
  'Je kunt je eigen quiz niet met jezelf delen.': 'You cannot share a quiz with yourself.',
  'De quiz kan niet met dit account worden gedeeld.': 'This quiz cannot be shared with that account.',
  'Quizmedewerker niet gevonden.': 'Quiz collaborator not found.',
  'Deze quiz is gewijzigd. Open de quiz opnieuw.': 'This quiz has changed. Reopen it.',
  'Vernieuw de quiz voordat je wijzigingen opslaat.': 'Refresh the quiz before saving changes.',
  'Deze actie is nu niet mogelijk.': 'This action is not available now.',
  'Onjuiste quizmasternaam of wachtwoord.': 'Incorrect quizmaster name or password.',
  'Je aanvraag wacht nog op goedkeuring van de beheerder.': 'Your request is still waiting for the administrator’s approval.',
  'Je aanvraag is niet goedgekeurd.': 'Your request was not approved.',
  'Aanvragen zijn momenteel gesloten.': 'Access requests are currently closed.',
  'Deze quizmasternaam is al in gebruik.': 'That quizmaster name is already in use.',
  'Kies een wachtwoord van 12 tot 256 tekens.': 'Choose a password of 12 to 256 characters.',
  'Dit wachtwoord is te makkelijk te raden. Kies een wachtwoord dat niet veel gebruikt wordt en geen gebruikersnaam of Roundmates bevat.': 'This password is too easy to guess. Choose one that is not widely used and does not contain your username or Roundmates.',
  'Vertel in 10 tot 300 tekens waarom je quizmaster wilt worden.': 'Tell us in 10 to 300 characters why you want to become a quizmaster.',
  'Gebruik 3 tot 120 tekens voor je contactgegevens, of laat het veld leeg.': 'Use 3 to 120 characters for your contact details, or leave the field empty.',
  'Er staan al veel aanvragen open. Probeer het later opnieuw.': 'There are already many open requests. Try again later.',
  'Gebruik 3 tot 32 letters, cijfers, streepjes of underscores voor de quizmasternaam.': 'Use 3 to 32 letters, numbers, hyphens or underscores for the quizmaster name.',
  'Gebruik 3 tot 32 letters (A-Z), cijfers, streepjes of underscores voor de gebruikersnaam. Spaties zijn niet toegestaan.': 'Use 3 to 32 letters (A-Z), numbers, hyphens or underscores for the username. Spaces are not allowed.',
  'Gebruik een weergavenaam van 1 tot 60 tekens. Spaties zijn toegestaan.': 'Use a display name of 1 to 60 characters. Spaces are allowed.',
  'Je profiel is gewijzigd. Vernieuw de pagina en probeer het opnieuw.': 'Your profile has changed. Refresh the page and try again.',
  'Alleen quizmasteraccounts hebben een profiel.': 'Only quizmaster accounts have a profile.',
  'Alleen de beheerder kan quizmasters beheren.': 'Only the administrator can manage quizmasters.',
  'Quizmaster niet gevonden.': 'Quizmaster not found.',
  'Alleen een openstaande aanvraag kan worden beoordeeld.': 'Only an open request can be reviewed.',
  'De aanvraag is gewijzigd. Vernieuw de lijst en probeer het opnieuw.': 'The request has changed. Refresh the list and try again.',
  'Keur een aanvraag goed of wijs hem af in plaats van de toegang in te trekken.': 'Approve or decline a request instead of revoking access.',
  'Keur de aanvraag goed of wijs hem af voordat je hem verwijdert.': 'Approve or decline the request before deleting it.',
  'Deze link is ongeldig of verlopen.': 'This link is invalid or has expired.',
  'Het is even druk. Probeer het over een minuut opnieuw.': 'It is busy right now. Try again in a minute.',
  'Kies waarvoor we je e-mailadres mogen bewaren.': 'Choose what we may keep your email address for.',
  'Kies waar je je aanmeldt.': 'Choose where you are signing up.',
  'Dit e-mailadres staat niet op de lijst.': 'This email address is not on the list.',
  'Kies welke lijst je wilt exporteren.': 'Choose which list to export.',
  'Kies open of klaar.': 'Choose open or done.',
  'Beheerders delen hun quizzen niet met zichzelf.': 'Administrators do not share their quizzes with themselves.',
  'Deze quiz wordt niet (meer) met beheerders gedeeld.': 'This quiz is not (or no longer) shared with administrators.',
  'Alleen beheerders kunnen meehelpen met de quiz van een quizmaster.': 'Only administrators can help with a quizmaster’s quiz.',
  'Open de quiz in de beheerdersweergave om de assistent mee te laten kijken.': 'Open the quiz in the administrator view so the assistant can look at it.',
  'Schrijf eerst een bericht.': 'Write a message first.',
  'Een bericht mag maximaal 1000 tekens bevatten.': 'A message can contain at most 1000 characters.',
  'Dit gesprek zit vol. Stop de hulp en wis het gesprek om opnieuw te beginnen.': 'This conversation is full. Stop the help and delete the conversation to start over.',
  'Je verstuurt te snel berichten. Wacht even en probeer het opnieuw.': 'You are sending messages too fast. Wait a moment and try again.',
  'De hulp van beheerders staat uit. Vraag eerst opnieuw hulp.': 'Help from administrators is off. Ask for help again first.',
  'De hulp van beheerders staat uit.': 'Help from administrators is off.',
  'Dit gesprek is opgelost. Heropen het om verder te praten.': 'This conversation is resolved. Reopen it to keep talking.',
  'Dit gesprek is opgelost. Heropen het om te antwoorden.': 'This conversation is resolved. Reopen it to reply.',
  'Stop eerst de hulp van beheerders om het gesprek te wissen.': 'Stop the help from administrators first to delete the conversation.',
  'Kies open of opgelost.': 'Choose open or resolved.',
  'Er is nog geen gesprek voor deze quiz.': 'There is no conversation for this quiz yet.',
};

export function localizeError(message: string, locale: Language = language) {
  return locale === 'es' ? spanishErrors[message] ?? message : locale === 'en' ? errors[message] ?? message : message;
}
