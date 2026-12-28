namespace FriendsQuiz;

internal sealed record HostQuestion(int Number, int RoundNumber, string Round, string Text, string Mode,
    int Seconds, string? MiniGame, string? MediaKind);
internal sealed record ConversationPrompt(string Id, string Dutch, string English, string Spanish, string Kind = "conversation", int Level = 1);

internal static class Facilitation
{
    // The social edition has three moods. A higher mood adds rituals and never removes the gentler ones.
    public const int MaxSocialLevel = 3;

    public static readonly ConversationPrompt[] Prompts =
    [
        new("soundtrack", "Als deze tafel een opkomstnummer had, welk lied zou dat zijn?",
            "If this table had an entrance song, what would it be?",
            "Si esta mesa tuviera una canción de entrada, ¿cuál sería?"),
        new("mascot", "Bedenk samen een mascotte voor jullie tafel. Hoe heet die?",
            "Invent a mascot for your table. What is its name?",
            "Inventad una mascota para vuestra mesa. ¿Cómo se llama?"),
        new("superpower", "Welke nutteloze superkracht zou jij toch graag hebben?",
            "Which useless superpower would you still love to have?",
            "¿Qué superpoder inútil te encantaría tener?"),
        new("snack", "Welke snack verdient een eigen standbeeld?",
            "Which snack deserves its own statue?",
            "¿Qué aperitivo merece su propia estatua?"),
        new("holiday", "Jullie organiseren een nieuwe feestdag. Wat vieren jullie?",
            "You are inventing a new holiday. What are you celebrating?",
            "Estáis inventando una nueva fiesta. ¿Qué celebráis?"),
        new("film", "Wat zou de titel zijn van een film over deze quizavond?",
            "What would a film about this quiz night be called?",
            "¿Cómo se titularía una película sobre esta noche de concurso?"),
        new("robot", "Een robot komt op jullie feest. Welke dans leer je hem?",
            "A robot arrives at your party. Which dance do you teach it?",
            "Un robot llega a vuestra fiesta. ¿Qué baile le enseñáis?"),
        new("team", "Verzin een teamleus van precies drie woorden.",
            "Invent a team motto using exactly three words.",
            "Inventad un lema de equipo de exactamente tres palabras."),
    ];

    private static readonly ConversationPrompt[] SocialPrompts =
    [
        new("social-toast", "Toastmaster: verzin samen een toast van zeven woorden op jullie avond. Zeg hem hardop; een glas is niet nodig.",
            "Toastmaster: invent a seven-word toast to your night. Say it together; no glass needed.",
            "Maestros del brindis: inventad un brindis de siete palabras por esta noche. Decidlo juntos; no hace falta una copa.", "social"),
        new("social-never", "Nog nooit: bedenk een onschuldige reiservaring en voorspel of de meeste mensen die ooit hebben meegemaakt. Niemand hoeft iets over zichzelf te vertellen.",
            "Never yet: invent a harmless travel experience and predict whether most people have tried it. Nobody has to share a personal story.",
            "Nunca jamás: inventad una experiencia de viaje inofensiva y predecid si la mayoría la ha vivido. Nadie tiene que contar una historia personal.", "social"),
        new("social-dilemma", "Dilemmaduo: altijd een eigen opkomstnummer, of altijd een applaus bij binnenkomst? Bespreek waarom; geen goede of foute keuze.",
            "Dilemma duo: always have an entrance song, or always get applause when you arrive? Discuss why; neither choice is wrong.",
            "Dúo de dilemas: ¿tener siempre una canción de entrada o recibir siempre aplausos al llegar? Hablad de por qué; ninguna respuesta es incorrecta.", "social"),
        new("social-rule", "Tafelregel: verzin een grappige begroeting voor de volgende pauze. Wie liever gewoon hallo zegt, doet ook mee. Geen straffen.",
            "Table rule: invent a funny greeting for the next break. A regular hello counts too. No penalties.",
            "Regla de la mesa: inventad un saludo divertido para la próxima pausa. Un saludo normal también vale. Sin castigos.", "social"),
        new("social-pitch", "Caféfantasie: bedenk in tweetallen een naam en slogan voor een café op de maan. Deel een verzonnen verhaal, geen persoonlijke geheimen.",
            "Café fantasy: in pairs, invent a name and slogan for a café on the moon. Share a fictional story, not personal secrets.",
            "Café de fantasía: por parejas, inventad un nombre y un eslogan para un café en la Luna. Compartid una historia ficticia, no secretos personales.", "social"),
        new("social-cheers", "Samen proosten: noem iets kleins dat vandaag goed ging, of verzin iets. Zeg samen proost. Met elk drankje of zonder; drinken is geen opdracht.",
            "Cheers together: name one small thing that went well today, or invent one. Say cheers together. Any drink or none; drinking is not a task.",
            "Brindis en grupo: mencionad algo pequeño que haya salido bien hoy, o inventadlo. Decid «salud» juntos. Con cualquier bebida o sin ella; beber no es una tarea.", "social"),
        new("social-water", "Waterronde: kies iets fris of een glas water en proost op iets kleins dat goed ging. Liever niets drinken? Een duim omhoog telt ook. Geen opdracht.",
            "Water round: pick a soft drink or a glass of water and toast something small that went well. Prefer no drink? A thumbs-up counts too. Not a task.",
            "Ronda de agua: elegid un refresco o un vaso de agua y brindad por algo pequeño que haya salido bien. ¿Prefieres no beber? Un pulgar hacia arriba también vale. No es una tarea.", "social"),
        new("social-ride", "Veilig thuis: spreek samen af hoe iedereen straks veilig thuiskomt: lopend, per fiets, met het ov, een taxi of een nuchtere chauffeur. Niemand rijdt na alcohol.",
            "Home safe: agree together how everyone gets home safely later: on foot, by bike, public transport, a taxi or a sober driver. Nobody drives after alcohol.",
            "A casa seguros: acordad cómo vuelve cada persona a casa de forma segura: a pie, en bici, en transporte público, en taxi o con un conductor que no haya bebido. Nadie conduce después de beber alcohol.", "social"),
        new("social-compliment", "Complimentenronde: geef iemand aan tafel een licht, oprecht compliment over iets van vanavond. Liever niemand uitlichten? Applaus voor de hele groep werkt ook.",
            "Compliment round: give someone at the table a light, sincere compliment about something from tonight. Rather not single anyone out? Applause for the whole group works too.",
            "Ronda de cumplidos: dedica a alguien de la mesa un cumplido ligero y sincero sobre algo de esta noche. ¿Prefieres no señalar a nadie? Un aplauso para todo el grupo también vale.", "social", 2),
        new("social-twotruths", "Twee waarheden en een leugen: verzin drie uitspraken over een bedacht personage, zoals een scheepskapitein of een kok. De groep raadt welke niet klopt. Niets over jezelf.",
            "Two truths and a lie: invent three statements about a made-up character, such as a ship captain or a chef. The group guesses which one is false. Nothing about yourself.",
            "Dos verdades y una mentira: inventad tres frases sobre un personaje ficticio, como una capitana de barco o un cocinero. El grupo adivina cuál es falsa. Nada sobre vosotros mismos.", "social", 2),
        new("social-ban", "Verboden woord: kies samen een alledaags woord dat vanavond verboden is. Als het valt, zegt de groep vrolijk ‘oeps’. Geen drankje en geen straf.",
            "Banned word: pick an everyday word together that is off-limits tonight. If it slips out, the group cheerfully says ‘oops’. No drink and no penalty.",
            "Palabra prohibida: elegid juntos una palabra cotidiana que esta noche queda prohibida. Si se escapa, el grupo dice alegremente «¡ups!». Sin bebida y sin castigo.", "social", 2),
        new("social-hottake", "Gewaagde mening: deel een onschuldige, impopulaire mening over eten, films of vakanties. De groep antwoordt met een duim omhoog of omlaag. Passen mag altijd.",
            "Hot take: share a harmless, unpopular opinion about food, films or holidays. The group answers with a thumbs-up or thumbs-down. Passing is always fine.",
            "Opinión polémica: comparte una opinión inofensiva e impopular sobre comida, películas o vacaciones. El grupo responde con el pulgar hacia arriba o hacia abajo. Siempre se puede pasar.", "social", 3),
        new("social-redflag", "Rode en groene vlaggen: bedenk samen grappige rode en groene vlaggen voor de perfecte feestgast, zoals ‘neemt zijn eigen speaker mee’. Over gedrag in het algemeen, niet over mensen hier.",
            "Red and green flags: invent funny red and green flags for the perfect party guest, such as ‘brings their own speaker’. About behaviour in general, not about people here.",
            "Banderas rojas y verdes: inventad banderas rojas y verdes divertidas para el invitado de fiesta perfecto, como «trae su propio altavoz». Sobre comportamientos en general, no sobre las personas presentes.", "social", 3),
        new("social-review", "Restaurantcriticus: geef deze avond in één zin een recensie, alsof je een culinair criticus bent. Over de avond, niet over mensen. Passen mag.",
            "Restaurant critic: review tonight in one sentence, as if you were a food critic. About the evening, not about people. Passing is fine.",
            "Crítico gastronómico: haced una reseña de esta noche en una sola frase, como si fuerais críticos gastronómicos. Sobre la velada, no sobre las personas. Se puede pasar.", "social", 3),
    ];

    // Social rituals appear from their level upwards, so a gentle quiz never offers the bolder ones.
    public static ConversationPrompt[] Available(bool social, int level) =>
        social ? [.. Prompts, .. SocialPrompts.Where(prompt => prompt.Level <= level)] : Prompts;

    public static bool BetweenQuestions(Phase phase) =>
        phase is Phase.Lobby or Phase.RoundIntroduction or Phase.QuestionReady or Phase.Leaderboard;
}
