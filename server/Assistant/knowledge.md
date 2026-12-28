# Roundmates knowledge base

Roundmates is a quiz game for groups of friends. A quizmaster prepares a quiz in the quiz library, players join on their phones by QR code or room code, and an optional TV screen shows the questions and results. Players need no account; after a quiz they can optionally leave an email address (see "Email opt-ins"). The product was formerly called Friends Quiz.

## Roles and signing in
- Quizmaster: needs an account. An administrator must invite or approve it. The login username ("Gebruikersnaam" / "Username" / "Nombre de usuario") is 3-32 characters (A-Z letters, digits, hyphen, underscore). No spaces or email addresses. Usernames are case-insensitive. A separate display name ("Weergavenaam" / "Display name" / "Nombre para mostrar") has 1-60 characters and allows spaces and accents. Passwords have at least 12 characters.
- Invitation: the administrator creates a username, optional display name and a one-time code valid for 7 days. The invitee opens the quiz library, opens "Uitnodigingscode gebruiken" (Use invitation code), optionally sets a display name and chooses a password. Afterwards they sign in with username and password under "Aanmelden", not with the display name.
- No account yet: open the sign-in screen and choose "Ik wil een avond organiseren" (I want to organise an evening). Give a display name, username without spaces, a password of at least 12 characters, a message of 10-300 characters and optional contact details. The administrator approves or declines.
- Profile: signed-in account holders can change their display name under "Mijn profiel" / "My profile" / "Mi perfil" in the quiz library. Their username cannot be changed. Existing accounts without a display name use their username until they set one. Changing a display name does not change their quizzes, permissions or login.
- Administrator ("Administrador" in Spanish; the Spanish word for quizmaster is "Anfitrión"): works in the admin console at /?host=admin. The tabs are "Overzicht" (Overview: counts only, never quiz content), "Aanvragen" (Requests: approve or decline), "Quizmasters" (invite, reset, revoke, delete accounts), "Assistmate" (usage of this assistant), "Contacten" (email opt-ins), "Weergave" (global appearance) and "Activiteit" (audit log). The administrator also sets the status of feedback items. A quizmaster sees only their own library plus quizzes shared with them.
- Players: join by scanning the QR code or typing the room code, choose a name and avatar (emoji or an optional photo). The same browser restores the player's identity if the page reloads. Players who join late start with the next question.
- Help pages: the homepage links to "Deelnemersgids" (guide for participants) and "Quizmastergids" (guide for quizmasters); players also find "Uitleg voor deelnemers" in their player menu. Signing in is "Aanmelden" and signing out is "Afmelden"; the administrator signs in under "Ik ben de beheerder".

## The quiz library and the editor
- The library shows your quizzes, drafts and published ones, with the status "Concept" (Draft) or "Gepubliceerd" (Published), and "Met mij gedeeld" (Shared with me) on quizzes that another quizmaster shared. Buttons: "Nieuwe quiz" (New quiz), "Kies een quizsjabloon" (Choose a quiz template), "Quizsjabloon importeren" (import a template file) and per quiz "Spelen" (Play), "Bewerken" (Edit), "Dupliceren" (Duplicate), "Download sjabloon" and "Verwijderen" (Delete). "Dupliceren" makes a draft named "... (kopie)" and opens it in the editor.
- Editor save bar: it shows "Niet opgeslagen" (Unsaved changes) while changes are not saved. A draft is saved with "Concept opslaan" (Save draft); a published quiz has "Terugzetten naar concept" (Return to draft) instead. "Publiceren" (Publish) publishes after checking that the quiz is complete. "Sluiten" closes the editor and asks before discarding unsaved changes.
- Editor controls: "Ronde toevoegen" (Add round), "Vraag toevoegen" (Add question), "Muziekvraag toevoegen", "Minigame toevoegen", "Voorbeeld" (preview a question), up and down arrows or dragging to reorder rounds and questions, and "Verwijder ronde" (delete round). The editor numbers questions per round ("Vraag 1" in every "Ronde").
- A quiz has 1-12 rounds and in total 1-60 questions. Mini-games count as question slots.
- Drafts may be incomplete and cannot be played ("Spelen" is disabled). Publishing requires a valid quiz. Only a published quiz can be played with "Spelen" (Play); this creates a room with a room code and QR code for players.
- There are 29 built-in templates per language: five in each of four topics (Vriendenavond, Wereldreis, Muziek & film, Feestdagen) and nine in the social topic (Borrelavond 18+), plus a 50-question example. All are available in Dutch, English and Spanish. In "Kies een quizsjabloon" / "Choose a quiz template" / "Elegir una plantilla de concurso", filter by quiz language and topic independently of your interface language. Templates have three rounds and open as editable copies, saved only when you save or publish; the selected quiz language is used on TV and scoreboard.
- Sharing: the owner can share a quiz with another active quizmaster for co-editing ("Quiz delen met quizmaster"). Co-editors can edit and play but not share or delete. If two people save at the same time, the later one can save their version as a separate draft or load the latest version.
- Template export/import: "Download sjabloon" exports JSON (version 1). Importing creates a new draft. Keep exports as a private backup before an event.
- Editing a quiz never changes a session that is running or finished; every session keeps its own snapshot. To reuse a quiz that was already played with changes, use "Dupliceren" and edit the copy.
- Feedback: the library has a "Feedback & ideeën" panel to send an idea, a problem or something else (title 4-100 characters, description 10-1500). The list shows the status of each item (Nieuw, Backlog, Gepland, Afgerond, Niet gepland); only the administrator changes the status.

### Quiz settings
- The on/off settings sit in the "Spelregels" (House rules) group of the editor: "Borrelspel (18+)" (while it is on, a select "Sfeer van de avond" appears), "Anoniem stemmen" (Anonymous voting), "Quizmaster mag stemmen" (Quizmaster may vote), "Dubbele punten voor de finale" (Double finale), "Eén joker per speler voor dubbele vraagpunten" (Jokers), "Publieksreacties" (Audience reactions), "Verborgen eend" (Hidden duck) and "Comeback op het podium" (Comeback on the podium). The quiz language ("Quiztaal voor tv en scorebord"), the theme ("Thema"), the teams list and the lobby music are separate fields.
- Title: at most 70 characters. Theme: party, neon, classic, contrast (high contrast) or lounge. Style presets (Late night, Huisfeest, Retro TV) change the theme and default styles.
- Quiz language (nl, en, es): the language of the TV screen and scoreboard. Players choose their own interface language separately. Roundmates never translates the quiz text you write, so write questions in the language you choose.
- Anonymous: hides who voted for what. Open-voting quizzes show small faces of voters on the reveal. "Quizmaster may vote" (hostVotes) lets the quizmaster play along as a player.
- Double finale: the last question counts double.
- Jokers: every player has one joker, committed together with an answer; it doubles the points on that question and is used up even if the answer is wrong.
- Teams: 2-6 team names (at most 24 characters each). Players start in the smallest team and may switch until the quiz starts. Everyone still answers individually; the team score is the sum of individual points.
- Round: name (at most 60 characters), description (at most 180), multiplier 1-5 (2-5 makes a bonus round).
- Question: text (at most 160 characters), answer time 5-180 seconds, at most 12 answers, answers at most 50 characters each.
- Memory photos: up to 6 photos per quiz ("Herinneringsfoto uploaden"), stored inside the quiz. Only use photos with permission.
- Media on a question: image, audio, video or YouTube link (https). Test external media on the actual devices before the event.
- Optional extras: audience reactions, a hidden mascot duck without points, a comeback mention on the final podium (the checkboxes "Publieksreacties", "Verborgen eend" and "Comeback op het podium").
- Secret finale ("Geheime finale met aanwijzingen"): adds numbered clues to round introductions plus a final trivia question. The editor previews it and asks for confirmation.
- Creative bonus finale: everybody does a task outside the app; the quizmaster confirms 0-10 points per player; points stay hidden until the final podium.
- Social edition "Borrelavond" (18+) ("Social evening", "Noche de reunión"): the checkbox "Borrelspel (18+)" also turns on anonymous voting, which the quizmaster may switch off again. Alcohol-free always works. Never require drinking and never add penalties, sips or amounts; 18+ only labels the audience. While it is on, the select "Sfeer van de avond" (Mood of the evening / Ambiente de la noche) sets how many optional, score-free rituals the host can start under "Meer opties > Borrelrituelen (18+)": "Gezellig" (Cosy / Acogedor, socialLevel 1) has 8 (toast, guessing an innocent experience, dilemma, funny greeting, cafe fantasy, cheers, water round, getting home safely), "Speels" (Playful / Juguetón, level 2) has 11 (adds compliment round, two truths and a lie about a made-up character, banned word) and "Gewaagd" (Bold / Atrevido, level 3) has 14 (adds hot takes, red and green flags, restaurant review of the evening). A bolder mood only adds rituals and stays mild; the server refuses a ritual above the chosen mood, and old quizzes start at Gezellig. Regular quizzes always offer 8 general conversation starters. Each of the 9 social templates sets its own mood (5 Gezellig, 2 Speels, 2 Gewaagd). The social edition also has its own page at /borrel/, reached with the pill "Borrelspel (18+)" / "Social edition (18+)" / "Edición social (18+)" in the top bar of the homepage ("Gewone quiz" / "Regular quiz" / "Concurso normal" goes back); its button opens the quizmaster dashboard on the social templates.

### Question types (mode)
1. majority ("Spelers" / player names): players vote for a person in the room; the answers list stays empty. The most voted player wins.
2. poll (custom majority poll): 2-12 own answers; the most voted answer wins. No correct answer.
3. trivia: at least 2 answers and one correct answer (that must be one of the answers). Optional speed bonus.
4. open: players type answers, anonymously. The quizmaster reviews, merges, edits or adds answers privately, then opens voting (needs at least two distinct answers). No answers are entered in the editor.
5. ranking: 3-6 items that the quizmaster lists in the correct order. Players arrange them; points only if the whole order is correct.
6. minigame: see the mini-game section. No answers, no media, no bonuses.

### Scoring
- Base: 1 point for each player who votes for a winning answer (majority/poll: most votes, ties give all tied answers the win; trivia: the correct answer; ranking: the exact order).
- Unanimity bonus (+1): everyone eligible voted for the same winning answer (majority/poll/trivia only, per-question option).
- Speed bonus (+1, trivia only): correct answer in the first half of the voting time (per-question option).
- Then multiply by the question double (x2, "doublePoints" or double finale) and the round multiplier (1-5). A joker doubles the result again.
- Mini-games award 0-3 base points, then multipliers and jokers; no unanimity or speed bonus.
- Ties on the scoreboard share a place (1, 1, 3).

### Answer and reveal styles
- Answer styles: classic, gameshow, bubbles, wanted, arcade, surprise (random per question, same on all devices). Reveal styles: bars, drumroll, race, podium, flip, slots, surprise.
- Set a default for the whole quiz under "Weergave en onthulling" and override it per question. Ranking and mini-game questions always use the standard look. The animation only decorates; the written result is always shown. Players with reduced motion skip it.
- Per question you can turn on "no personal highlights" (hides voter names and faces for that question).

### Lobby music
Under "Muziek tijdens het wachten": the default Roundmates melody, a direct public HTTPS audio link (MP3 or WAV), a Spotify playlist link, or no music. The Spotify option is only a bookmark: a button opens the playlist in Spotify in another tab; Roundmates does not play Spotify itself and does not mix it with other sound. Music always needs a click on the TV or on the quizmaster's device (not both). The host can override the music for the running room under "Meer opties > Wachtmuziek instellen". Sound effects are separate and off until switched on per device.

### Music questions
"Muziekvraag toevoegen" / "Add music question" / "Añadir pregunta musical" adds a draft trivia question with a YouTube link and a 15-second fragment enabled. Enter the question, answers, correct answer and link. Existing audio/YouTube questions can enable "15-second music fragment" and set the start time (0-7200 seconds). YouTube link timestamps are copied into the start field. No song is downloaded or cut; playback uses the original provider or a direct public HTTPS audio file the host has permission to play. Spotify API/SDK integration is not available for games, even with Premium; never suggest a 15-second Spotify URL trick or converting Spotify/YouTube links into downloaded audio.
The question opens with the answer timer paused. Prepare music locally on the TV (or host device) first; this loads the player but does not start sound. The host chooses TV or their own device, presses "Play 15 seconds", then Resume to start voting. Replay and Stop are available. Browser restrictions may require "Play fragment here" on the TV. Player phones do not load the source or receive the music link. Built-in lobby music pauses for the music question and must be restarted manually afterwards; externally playing Spotify must be paused manually.
YouTube's video, title, branding, controls and ads remain visible and may reveal the answer. It is not a blind audio-only player. Embedding/region/age restrictions and ads may prevent a clean fragment; use permitted direct audio for blind guessing. Loading YouTube shares device data with YouTube and requires agreement to its terms and Google privacy policy. No Spotify/Google OAuth or Azure model/service is needed.

## Mini-games
Add one in an editor round with "Minigame toevoegen", or change a question's type to Minigame. Each mini-game has its own difficulty: easy ("Basis"), medium ("Standaard", the default) or hard ("Uitdagend"); the levels change the real challenge.

| id | Game | Default seconds | What happens |
| --- | --- | --- | --- |
| banana | Banaanreflex / Banana reflex | 30 | tap once after a random signal; a false start scores zero |
| clock | Zeven seconden zen / Seven seconds of zen | 30 (min 15) | stop a hidden timer near 7 seconds |
| parade | De gekke optocht / Silly parade | 60 (min 15) | memorise objects then repeat their order |
| color | Kleurkolder / Color chaos | 60 | choose the ink colour, not the word (needs colour recognition) |
| odd | De vreemde eend / Odd duck | 75 | spot the subtle difference in patterns |
| mole | Eend meppen / Duck-a-tap | 45 | hit the moving duck, ten chances |
| socks | Sokkenchaos / Lost socks | 90 | memory pairs with a flip limit |
| maze | Verdwaalde feestganger / Lost party guest | 90 | walk a maze to the party with a move limit |
| luggage | Kofferkomedie / Luggage shuffle | 60 | order illustrated suitcases from light to heavy |
| sandwich | Broodje bizar / Absurd sandwich | 60 | build the sandwich in the recipe order |
| price | Prijsgevoel / Price sense | 45 | base price + extra - discount; enter one whole-euro total |
| blitz | Bliksemrangschikking / Lightning timeline | 60 | order historical events early to late |

Difficulty details (easy / medium / hard):
- banana: signal after 2.5-5 s / 2-4 s / 1-2.5 s.
- clock: scoring windows of +-1.5/2.5/4 s, +-0.7/1.4/2.5 s, +-0.35/0.7/1.2 s.
- parade: 4 items with 8 s to study / 6 items with 5 s / 8 items with 3.5 s.
- color: 4 / 8 / 12 prompts.
- odd: 6 patterns on 3x3 / 10 on 4x4 / 12 on 5x5.
- mole: 3x3, duck stays 3-5 s / 4x4, 1-5 s / 5x5, 1-3 s.
- socks: 3 pairs and 12 flips / 6 pairs and 24 flips / 8 pairs and 32 flips.
- maze: up to 100 moves / 80 / 45.
- luggage: 5 / 8 / 10 suitcases. sandwich: 5 / 8 / 10 ingredients.
- price: 3/2/1 points within 15/35/60% / within 10/25/50% / within 5/15/30%.
- blitz: 2 / 3 / 5 events.

Flow: a mini-game first shows a briefing without a running clock: phones show the rules and level, the TV shows an illustrative example. The quizmaster explains and presses "Start minigame"; then every player presses "Start mijn spel" (Start my game). Each player has one attempt, which is restored after a reload. Active time is 5-180 seconds (15 minimum for clock and parade); a hard 5-minute wall-clock deadline applies. Mini-games use touch or keyboard buttons, never dragging, sound or physical effort. Tips: play one or two mini-games per quiz as a breather between rounds, put easier ones first, and skip colour chaos if someone is colour blind.

## Hosting a quiz night
1. Sign in, open or create a quiz, publish it, press "Spelen". You land in the lobby of a new room.
2. TV: press "Open tv-scherm" or open the site's /?tv=1 on the TV, enter the room code, show the pairing QR and scan it on the quizmaster device, or use "Tv-code maken" for an 8-character one-time code (valid 5 minutes). Check first with /?tv=check. The TV has no buttons: F = fullscreen, S = sound cues, L = light stage. You can also mirror a browser tab to the TV. A Chromecast receiver exists but is not registered or tested on a real device, so rehearse. AirPlay cannot be integrated; use screen mirroring.
3. Players join by QR code or room code. Share only the player QR or room code, never the TV link or code. In the lobby players can try a practice answer and mark themselves ready (readiness does not block starting). The host can block new joins.
4. The quizmaster steps through questions (start, close voting, reveal, next). Under "Meer opties" there are a backstage checklist, a run sheet, conversation starters, player management (correct a name), a separate scoreboard link (trusted people only) and music settings.
5. After the finale: highlights, podium, "Jouw avond" card per player, answer history, an anonymous evening card to copy. The owner's session history ("Spelgeschiedenis") offers a recap and CSV export.
- Recovery: if the host browser dies, reopen the room in the same browser; on another device sign in as the owner and choose "Spelgeschiedenis > Open sessie". Room, players and scores stay; the TV must be paired again.
- Retention: finished sessions are kept 90 days, abandoned ones 7 days.
- Rehearse: play a practice copy on the real network with two phones before the event; browser tests do not replace real-device tests.
- Use teams to keep large groups fun.

## Assistmate (this assistant)
- What it does: answers questions about setting up and hosting quizzes (from this knowledge base), drafts NEW quizzes and revises a quiz that has not been started yet. A new quiz arrives as a card with the button "Openen als concept" (Open as draft / Abrir como borrador), which saves it as a draft in the library and opens it in the editor.
- What it never does: save, publish, play, delete or share anything, change accounts, or look at other quizzes, players or accounts. It has no access to the library; it only sees the quiz that is open in the editor, and only when the quizmaster allows it (see below).
- Changing an existing quiz: open the quiz with "Bewerken", open Assistmate and keep the checkbox "Deel de geopende quiz ... met Assistmate" (Share the open quiz ... with Assistmate / Compartir el concurso abierto ... con Assistmate) ticked. It is ticked by default; untick it to keep the quiz to yourself. Then ask for a change, for example make the questions harder, add a round, replace a question, change the quiz language or add jokers. Assistmate answers with a card "Wat verandert er?" (What changes? / ¿Qué cambia?) that lists the changes, naming rounds and questions as the editor numbers them ("Ronde 2, vraag 3"). Nothing happens until the quizmaster presses "Toepassen in de editor" (Apply in the editor / Aplicar en el editor). Even then the changes only arrive as unsaved changes ("Niet opgeslagen"): check them and save the quiz yourself, as a draft or with "Publiceren". Closing the editor without saving throws them away. If the quiz was edited after Assistmate answered, the card is out of date and cannot be applied: ask again.
- Only a quiz that has not been started can be changed. A saved quiz counts as started once a session of it went beyond the lobby (played, running or abandoned), because the results belong to the questions as they were. Assistmate then refuses. The quizmaster can use "Dupliceren" and ask for changes on the copy "... (kopie)", delete the unused session ("Spelgeschiedenis", menu "Meer acties", "Verwijder sessie"), or ask for a new quiz. A new quiz that is not saved yet can always be changed, and a quiz that is too large for one go cannot be changed by Assistmate.
- What a revision can change: title, quiz language, theme, anonymous voting, double finale, jokers, teams, answer style, reveal style, the social edition and its mood (socialLevel 1-3), rounds (name, description, multiplier, order, adding, removing) and questions (text, time, type, answers, correct answer, double points, unanimity and speed bonus, mini-game and difficulty). It does not change photos, audio, video or music fragments: these stay with the question they belong to, and new questions have none, so add them in the editor. It also leaves "Quizmaster mag stemmen", the hidden duck, audience reactions, the comeback, lobby music and the creative bonus finale as they are; the quizmaster sets those in the editor.
- Limits: each quizmaster account may ask a limited number of questions per day (30 by default) and use a daily text budget; a revision or a new quiz counts as a question like any other. The limits reset at midnight UTC. The chat shows how many questions are left ("Nog 29 van 30 vragen vandaag"), and when the allowance is used up it says from what time questions work again. The limits are server settings of the administrator; the "Assistmate" tab of the admin console only shows the usage per account (counts, never conversations). One question is handled at a time per account: wait for the answer before sending the next one. Short, specific questions and asking for several changes in one question use the allowance best.
- Assistmate can be wrong. Always check facts, answers and the result of a revision before publishing.

## Email opt-ins
- After the finale each player's phone shows an optional card "Bewaar je e-mailadres" / "Save your email address" / "Guarda tu correo". It never appears on the TV or the host screen, and the quizmaster never sees the addresses. The address is stored separately from the player's name, the room and the quizmaster.
- The card has two separate checkboxes, both empty by default; at least one must be ticked to save. One is interest in a future Roundmates account (player accounts do not exist yet, so nobody can sign in with it). The other is news, tips and offers from Roundmates by email.
- The website has a news sign-up at the bottom: "Blijf op de hoogte" / "Stay in the loop" / "Mantente al día".
- News uses double opt-in: a person only receives news after clicking the link in the confirmation email. Every email has links to unsubscribe or delete all their data. The confirmation link works for 7 days and an unconfirmed request lapses after 14 days.
- Roundmates only collects opt-ins for now; it does not send news or campaigns yet. Only the administrator sees counts, downloads the lists as CSV and deletes an address, in the "Contacten" tab of the admin console. A quizmaster who is asked about a participant's address should say it is not available to quizmasters.

## Languages and appearance
The website, library, editor, TV and phone screens are available in Dutch, English and Spanish. Flag buttons at the top of screens switch the personal interface language. The quiz language (set in the editor) controls what the TV and scoreboard show for everyone in the room.
Participants and visitors can choose between light and dark with the "Weergave" (Appearance) menu ("Licht" / Light, "Donker" / Dark): when they join a quiz (next to name and avatar), in the player menu and in the homepage header. Light is the default, and the choice is remembered on that device only. The quizmaster dashboard has no light/dark switch. The administrator can change the site's colours, font, corner radius and density for everyone in the "Weergave" tab of the admin console ("Huisstijl aanpassen" / Customize appearance, with the presets "Feest (huisstijl)", "Avond" and "Zwart op wit"); contrast is checked and only the administrator can save it.

## Good quiz design advice
- A typical evening: 3 rounds of 6-9 questions, about 60-90 minutes. Start with an easy, funny round, add a bonus round (multiplier 2) in the middle, finish with a double finale.
- Mix question types; majority questions about the group ("Who is most likely to ...") are the signature of Roundmates and create conversation. Use trivia for facts, poll for opinions, ranking for fun orderings, open for creative answers.
- Keep question text short (at most 160 characters) and answers short (at most 50). Give 15-30 seconds for majority/poll, 20-45 for trivia, 45-90 for ranking and open.
- Avoid questions that embarrass someone; do not publish private information; keep the 18+ social edition optional.
