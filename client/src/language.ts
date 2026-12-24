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
  'Stemmen is niet meer mogelijk.': 'Voting is closed.',
  'Je kunt vanaf de volgende vraag stemmen.': 'You can vote starting with the next question.',
  'Je hebt al gestemd.': 'You have already voted.',
  'Kies een geldig antwoord.': 'Choose a valid answer.',
  'Er zijn minstens twee spelers nodig.': 'At least two players are needed.',
  'Er zijn minstens twee antwoorden nodig.': 'At least two answers are needed.',
  'Alleen spelers kunnen antwoorden insturen.': 'Only players can submit answers.',
  'Antwoorden insturen is gesloten.': 'Answer submissions are closed.',
  'Je kunt vanaf de volgende vraag meedoen.': 'You can participate starting with the next question.',
  'Je hebt al een antwoord ingestuurd.': 'You have already submitted an answer.',
  'Gebruik een antwoord van 1 tot 50 tekens.': 'Use an answer of 1 to 50 characters.',
  'Gebruik een uniek antwoord; maximaal 50 antwoorden zijn toegestaan.': 'Use a unique answer; at most 50 answers are allowed.',
  'Bij open antwoorden worden antwoorden door spelers voorgesteld.': 'For open questions, players suggest the answers.',
  'Alleen een actief account kan worden hersteld.': 'Only an active account can be reset.',
  'Geef de quiz een titel van maximaal 70 tekens.': 'Give the quiz a title of up to 70 characters.',
  'Geef de ronde een naam van maximaal 60 tekens.': 'Give the round a name of up to 60 characters.',
  'Voer een vraag van 1 tot 160 tekens in.': 'Enter a question of 1 to 160 characters.',
  'Voeg 2 tot 12 antwoorden toe, of gebruik spelersnamen.': 'Add 2 to 12 answers or use player names.',
  'Antwoorden moeten uniek zijn.': 'Answers must be unique.',
  'Publiceer de quiz voordat je hem speelt.': 'Publish the quiz before playing.',
  'Deze actie is nu niet mogelijk.': 'This action is not available now.',
};

export function localizeError(message: string) {
  return english ? errors[message] ?? message : message;
}
