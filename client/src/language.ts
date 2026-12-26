export const english = localStorage.getItem('friendsquiz:language') === 'en';
export const tr = (dutch: string, translated: string) => english ? translated : dutch;

export function switchLanguage() {
  localStorage.setItem('friendsquiz:language', english ? 'nl' : 'en');
  location.reload();
}

export const avatars: Record<string, string> = {
  star: '★', spark: '✦', bolt: 'ϟ', heart: '♥', moon: '☾', sun: '☀', crown: '♛',
};

const errors: Record<string, string> = {
  'Onjuiste quizmastersleutel.': 'Incorrect quizmaster key.',
  'Meld je aan als quizmaster.': 'Sign in as the quizmaster.',
  'Kamer niet gevonden.': 'Room not found.',
  'Quiz niet gevonden.': 'Quiz not found.',
  'Ongeldige sessiesleutel.': 'This session is no longer valid.',
  'Je bent uit de kamer verwijderd.': 'You were removed from the room.',
  'Deze ronde is al begonnen.': 'This round has already started.',
  'Deze kamer is vol.': 'This room is full.',
  'Deze naam is al in gebruik.': 'That name is already in use.',
  'Gebruik een naam van 1 tot 24 tekens.': 'Use a name of 1 to 24 characters.',
  'Kies een geldige speler.': 'Choose a valid player.',
  'Stemmen is niet meer mogelijk.': 'Voting is closed.',
  'Je kunt vanaf de volgende vraag stemmen.': 'You can vote starting with the next question.',
  'Je hebt al gestemd.': 'You have already voted.',
  'Kies een geldig antwoord.': 'Choose a valid answer.',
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
  'Alleen een actief account kan worden hersteld.': 'Only an active account can be reset.',
  'Deze uitnodiging is ongeldig, verlopen of al gebruikt.': 'This invitation is invalid, expired or already used.',
  'Deze uitnodiging is niet meer beschikbaar.': 'This invitation is no longer available.',
  'Vul één geldig e-mailadres in.': 'Enter one valid email address.',
  'Verzenden via Azure is nog niet ingesteld.': 'Sending through Azure is not configured yet.',
  'Azure heeft de uitnodigingsmail niet geaccepteerd.': 'Azure did not accept the invitation email.',
  'Azure Email kon niet worden aangemeld.': 'Could not authenticate to Azure Email.',
  'Het verzenden van de uitnodigingsmail is niet bevestigd.': 'Sending the invitation email could not be confirmed.',
  'Trek de toegang in voordat je dit account verwijdert.': 'Revoke access before deleting this account.',
  'Kies een geldig Friends Quiz-sjabloon.': 'Choose a valid Friends Quiz template.',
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
};

export function localizeError(message: string) {
  return english ? errors[message] ?? message : message;
}
