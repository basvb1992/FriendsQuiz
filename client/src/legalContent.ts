import type { Language } from './language';

export type LegalPageId = 'privacy' | 'voorwaarden' | 'contact';
export interface LegalSection { heading: string; paragraphs?: string[]; items?: string[] }
export interface LegalPageText { title: string; description: string; intro: string; sections: LegalSection[] }
interface LegalChrome { draft: string; draftTitle: string; updated: string; nav: string; home: string; labels: Record<LegalPageId, string>; footer: string }

/** Date the drafts were last checked against the code. Change it together with any wording change. */
export const legalVersion = '2027-01-01';

export const legalPaths: Record<LegalPageId, string> = { privacy: '/privacy/', voorwaarden: '/voorwaarden/', contact: '/contact/' };

export const legalChrome: Record<Language, LegalChrome> = {
  nl: {
    draftTitle: 'Concepttekst',
    draft: 'Deze tekst is een concept. Hij beschrijft wat Roundmates volgens de code nu doet, maar is nog niet juridisch beoordeeld en kan nog wijzigen.',
    updated: `Laatst bijgewerkt: ${legalVersion}`,
    nav: 'Juridische pagina’s',
    home: 'Naar Roundmates',
    labels: { privacy: 'Privacyverklaring', voorwaarden: 'Spelregels en voorwaarden', contact: 'Contact en verzoeken' },
    footer: 'Privacy, voorwaarden en contact',
  },
  en: {
    draftTitle: 'Draft text',
    draft: 'This text is a draft. It describes what Roundmates does today according to its code, but it has not been legally reviewed yet and may change.',
    updated: `Last updated: ${legalVersion}`,
    nav: 'Legal pages',
    home: 'Go to Roundmates',
    labels: { privacy: 'Privacy statement', voorwaarden: 'House rules and terms', contact: 'Contact and requests' },
    footer: 'Privacy, terms and contact',
  },
  es: {
    draftTitle: 'Texto provisional',
    draft: 'Este texto es un borrador. Describe lo que Roundmates hace hoy según su código, pero todavía no ha sido revisado legalmente y puede cambiar.',
    updated: `Última actualización: ${legalVersion}`,
    nav: 'Páginas legales',
    home: 'Ir a Roundmates',
    labels: { privacy: 'Declaración de privacidad', voorwaarden: 'Normas y condiciones', contact: 'Contacto y solicitudes' },
    footer: 'Privacidad, condiciones y contacto',
  },
};

export const legalText: Record<Language, Record<LegalPageId, LegalPageText>> = {
  nl: {
    privacy: {
      title: 'Privacyverklaring',
      description: 'Concept: welke gegevens Roundmates verwerkt, waarvoor, hoe lang we ze bewaren, welke diensten we gebruiken en hoe je gegevens kunt laten verwijderen.',
      intro: 'Roundmates is een quiz voor een eigen groep op tv en telefoon. Hieronder staat per onderdeel welke gegevens daarbij worden verwerkt.',
      sections: [
        { heading: 'Wie is verantwoordelijk', paragraphs: ['De beheerder van Roundmates is verantwoordelijk voor de verwerking op deze website. Naam en volledige gegevens van de verantwoordelijke worden nog toegevoegd. Een quizmaster die een avond organiseert, bepaalt zelf welke vragen en foto’s hij of zij in een quiz zet.'] },
        {
          heading: 'Meedoen als speler',
          paragraphs: ['Voor meedoen is geen account nodig. Je kiest een naam en een avatar; een foto of selfie is optioneel.'],
          items: [
            'Naam (1 tot 24 tekens), avatar en eventueel een kleine profielfoto. De foto wordt in je browser verkleind tot hooguit 128 pixels, zonder camera-metadata, en alleen bij de sessie bewaard.',
            'Je antwoorden en stemmen, punten, gekozen team en joker. Bij een anonieme sessie wordt niet bewaard wie wat stemde: die koppeling wordt na de puntentelling weggegooid.',
            'Een sessiesleutel in de lokale opslag van je browser, zodat je na een herlading weer in dezelfde kamer komt.',
            'Quizmasters kunnen herinneringsfoto’s in een quiz zetten. Spelers en gekoppelde schermen zien zo’n foto zodra de vraag opent.',
          ],
        },
        {
          heading: 'Quizmasters en beheerders',
          paragraphs: ['Quizmasters worden handmatig goedgekeurd. Voor een aanvraag en account verwerken we:'],
          items: [
            'quizmasternaam, weergavenaam en de reden van je aanvraag;',
            'je e-mailadres (verplicht bij een aanvraag), de verificatie daarvan en de mailstatus; de beheerder kan dit adres zien. Van je wachtwoord bewaren we alleen een hash;',
            'je quizzen, sjablonen, uitslagen en feedback; deze verdwijnen bij het verwijderen van het account.',
          ],
        },
        {
          heading: 'Feedback na afloop',
          paragraphs: ['Na de quiz kun je vrijwillig en anoniem feedback geven. We bewaren rol, taal, je antwoorden en de vrije tekst, zonder kamercode, naam, e-mailadres, IP-adres of browsergegevens. Een rij kan dus niet aan een avond of persoon worden gekoppeld. Deze feedback wordt na 90 dagen verwijderd. Schrijf in de vrije tekst geen persoonsgegevens.'],
        },
        {
          heading: 'Nieuws en accountinteresse per e-mail',
          paragraphs: ['Op de website en na afloop van een quiz kun je optioneel je e-mailadres achterlaten voor nieuws, tips en aanbiedingen of voor interesse in een toekomstig account. Dit staat los van de quiz en van de quizmaster. Voor nieuws sturen we eerst een bevestigingsmail (dubbele aanmelding). De mails over nieuws en accountinteresse bevatten links om te bevestigen, af te melden of al je gegevens te verwijderen. Bevestigde nieuwsaanmeldingen blijven bewaard tot je je afmeldt of je gegevens verwijdert; een adres dat alleen voor accountinteresse is bewaard, vervalt na twee jaar zonder activiteit.'],
        },
        {
          heading: 'Assistent voor quizmasters',
          paragraphs: ['Ingelogde quizmasters kunnen een AI-assistent gebruiken. Het bericht van de quizmaster en, als hij of zij dat aanvinkt, de geopende quiz (zonder mediaadressen) gaan naar een Azure OpenAI-model. Het gesprek blijft alleen in het browsertabblad en wordt niet door de server gelogd; wel bewaren we aantallen tokens en gebruik per account om het budget te bewaken. Voer geen gegevens van spelers in.'],
        },
        {
          heading: 'Hulp van beheerders',
          paragraphs: ['Een quizmaster kan de beheerder om hulp vragen bij één quiz. Dan kan de beheerder die quiz en het gesprek erover zien, maar nooit spelers, avonden of resultaten.'],
        },
        {
          heading: 'Verwerkers en hosting',
          items: [
            'Microsoft Azure: hosting (App Service), opslag van sessies, accounts en instellingen (Table Storage) en het versturen van e-mail (Azure Communication Services Email).',
            'Azure OpenAI: alleen voor de assistent voor quizmasters. Het model draait als wereldwijde implementatie (Global Standard): een bericht kan in elke Azure-regio ter wereld worden verwerkt, ook buiten de EU.',
            'Afbeeldingen, audio en video die een quizmaster als link toevoegt, haalt je apparaat rechtstreeks bij die website op; fragmenten kunnen van YouTube komen. Bij casten wordt Google Cast van Google geladen. Die partijen zien dan onder meer je IP-adres.',
            'We gebruiken geen Google Analytics, advertentiepixels of andere trackers en laden geen externe lettertypen.',
          ],
        },
        {
          heading: 'Cookies en lokale opslag',
          paragraphs: ['We plaatsen geen tracking- of advertentiecookies. Alleen noodzakelijke opslag wordt gebruikt:'],
          items: [
            'een inlogcookie voor quizmasters (alleen via HTTPS, niet leesbaar voor scripts; vervalt uiterlijk 12 uur na je laatste gebruik). Beheerders loggen in via Microsoft, met een eigen inlogcookie van 8 uur;',
            'lokale opslag: taalkeuze, licht/donker, sessiesleutels van spelers, quizmaster en scherm per kamer, de instelling voor schermovergangen, de keuze om voorstellen van de assistent automatisch toe te passen, de startchecklist, gesloten meldingen, dat je de feedbackvraag al hebt beantwoord en een reservekopie van nog niet opgeslagen quizwerk (weg na opslaan, weggooien of uitloggen);',
            'tabbladopslag: het gesprek met de assistent, de voortgang van de startgids en afvinklijst per kamer, sleutels uit een koppellink, je verzonden antwoorden, dat je scherm wakker mag blijven en een eendenbadge. Deze verdwijnt als je het tabblad sluit.',
          ],
        },
        {
          heading: 'Bewaartermijnen',
          items: [
            'Beëindigde sessies, met spelers en foto’s: 90 dagen. Verlaten sessies: 7 dagen na de laatste activiteit. Een quizmaster kan een sessie eerder verwijderen.',
            'Anonieme feedback: 90 dagen.',
            'Niet-bevestigde aanvragen voor een account: verwijderd na 14 dagen. Bevestigingslinks werken zeven dagen.',
            'Nieuws- en accountadressen: zie hierboven.',
          ],
        },
        {
          heading: 'Jouw rechten',
          paragraphs: ['Je kunt vragen om inzage, correctie of verwijdering van je gegevens, bezwaar maken en een klacht indienen bij de Autoriteit Persoonsgegevens. Een e-mailadres voor nieuws of accountinteresse verwijder je zelf met de link in die mails. Quizmasters vragen de beheerder om hun account te verwijderen. Voor gegevens uit een quiz kun je terecht bij de quizmaster, die sessies kan verwijderen, of via de contactpagina.'],
        },
        {
          heading: 'Kinderen en 18+',
          paragraphs: ['Het borrelspel is alleen voor volwassenen (18+). Voor jongere spelers is de toestemming van een ouder of verzorger en de rol van de quizmaster nog juridisch te beoordelen.'],
        },
        { heading: 'Grondslagen', paragraphs: ['De rechtsgrondslagen per doel (zoals toestemming, uitvoering van de dienst en gerechtvaardigd belang) worden bij de juridische controle vastgesteld en hier toegevoegd.'] },
      ],
    },
    voorwaarden: {
      title: 'Spelregels en voorwaarden',
      description: 'Concept: de spelregels en voorwaarden voor spelers en quizmasters van Roundmates, de quiz voor je eigen groep op tv en telefoon.',
      intro: 'Roundmates is bedoeld voor een gezellige avond met je eigen groep. Deze regels helpen om dat zo te houden.',
      sections: [
        { heading: 'Voor iedereen', items: ['Wees aardig voor elkaar en gebruik geen kwetsende, discriminerende of onwettige inhoud.', 'Gebruik een naam waar je groep zich prettig bij voelt en deel geen gevoelige persoonsgegevens in antwoorden, namen of vrije tekst.', 'Probeer de dienst niet te verstoren of te misbruiken.'] },
        { heading: 'Spelers', items: ['Je doet vrijwillig mee. Een profielfoto is optioneel; gebruik alleen een foto waarvan je weet dat je die mag gebruiken.', 'Toegang tot een kamer krijg je met een code of QR-code van de quizmaster. Deel die code niet buiten de groep.'] },
        { heading: 'Quizmasters', items: ['Een account wordt handmatig goedgekeurd en kan worden ingetrokken. Houd je inloggegevens privé.', 'Je bent verantwoordelijk voor de vragen, foto’s en links in je quizzen. Plaats alleen herinneringsfoto’s met toestemming van de mensen die erop staan.', 'Je modereert voorgestelde open antwoorden voordat ze worden getoond.', 'Je beslist of een avond anoniem is en kunt een sessie verwijderen.', 'Bij het borrelspel (18+) zijn alleen volwassenen welkom; alcohol is nooit verplicht en er zijn geen drinkstraffen.'] },
        { heading: 'Assistent', paragraphs: ['Voorstellen van de assistent kunnen fouten bevatten. Controleer ze voordat je een quiz gebruikt. De assistent slaat niets zelf op of publiceert niets.'] },
        { heading: 'Beschikbaarheid en aansprakelijkheid', paragraphs: ['Roundmates is een dienst in ontwikkeling. We streven naar een werkende dienst, maar kunnen geen ononderbroken beschikbaarheid of bewaarde gegevens garanderen. Exporteer quizzen en uitslagen die je wilt bewaren. De juiste formulering van aansprakelijkheid en toepasselijk recht wordt bij de juridische controle toegevoegd.'] },
        { heading: 'Wijzigingen', paragraphs: ['We kunnen deze tekst aanpassen. De datum bovenaan laat zien wanneer dit voor het laatst is gebeurd.'] },
      ],
    },
    contact: {
      title: 'Contact en verzoeken',
      description: 'Hoe je Roundmates bereikt, gegevens laat verwijderen, je afmeldt voor nieuws, een quizmasteraccount aanvraagt of een melding doet.',
      intro: 'Zo kom je met Roundmates in contact en zo regel je verzoeken over je gegevens.',
      sections: [
        { heading: 'Gegevens verwijderen of je afmelden', items: ['Je e-mailadres verwijderen of je afmelden voor nieuws: gebruik de link onderaan de mails over nieuws of accountinteresse.', 'Gegevens uit een quiz (naam, foto, antwoorden): vraag de quizmaster van die avond de sessie te verwijderen.', 'Quizmasters verwijderen zelf sessies en quizzen in hun dashboard. Je account laten verwijderen: vraag het de beheerder via ‘hulp vragen’ bij een quiz.'] },
        { heading: 'Een quizmasteraccount aanvragen', paragraphs: ['Dat kan met het aanvraagformulier op de inlogpagina. De aanvraag wordt handmatig beoordeeld.'] },
        { heading: 'Hulp en meldingen', paragraphs: ['Quizmasters kunnen in hun bibliotheek feedback sturen en hulp van de beheerder vragen. Voor vragen over privacy of een melding over een quiz is een algemeen contactadres nog in voorbereiding; het wordt hier toegevoegd zodra het bekend is.'] },
      ],
    },
  },
  en: {
    privacy: {
      title: 'Privacy statement',
      description: 'Draft: what data Roundmates processes, why, how long we keep it, which services we use and how you can have your data deleted.',
      intro: 'Roundmates is a quiz for your own group on TV and phones. Below you can see which data is processed for each part.',
      sections: [
        { heading: 'Who is responsible', paragraphs: ['The administrator of Roundmates is responsible for the processing on this website. The name and full details of the responsible party will be added. A quizmaster who runs an evening decides which questions and photos go into a quiz.'] },
        {
          heading: 'Playing as a participant',
          paragraphs: ['You do not need an account to join. You pick a name and an avatar; a photo or selfie is optional.'],
          items: [
            'Name (1 to 24 characters), avatar and optionally a small profile photo. The photo is shrunk in your browser to at most 128 pixels, without camera metadata, and kept only with the session.',
            'Your answers and votes, points, chosen team and joker. In an anonymous session, who voted for what is not kept: that link is discarded after scoring.',
            'A session key in your browser’s local storage, so you return to the same room after a reload.',
            'Quizmasters can add memory photos to a quiz. Players and paired screens see such a photo once its question opens.',
          ],
        },
        {
          heading: 'Quizmasters and administrators',
          paragraphs: ['Quizmasters are approved by hand. For a request and account we process:'],
          items: [
            'quizmaster name, display name and the reason for your request;',
            'your email address (required for a request), its verification and the mail status; the administrator can see this address. For your password we only keep a hash;',
            'your quizzes, templates, results and feedback; these are removed when the account is deleted.',
          ],
        },
        {
          heading: 'Feedback after a quiz',
          paragraphs: ['After the quiz you can give voluntary, anonymous feedback. We keep role, language, your answers and the free text, without room code, name, email address, IP address or browser details. A row therefore cannot be linked to an evening or a person. This feedback is deleted after 90 days. Do not write personal data in the free text.'],
        },
        {
          heading: 'News and account interest by email',
          paragraphs: ['On the website and after a quiz you can optionally leave your email address for news, tips and offers or for interest in a future account. This is separate from the quiz and from the quizmaster. For news we first send a confirmation email (double opt-in). The emails about news and account interest contain links to confirm, unsubscribe or delete all your data. Confirmed news subscriptions are kept until you unsubscribe or delete your data; an address kept only for account interest lapses after two years without activity.'],
        },
        {
          heading: 'Assistant for quizmasters',
          paragraphs: ['Signed-in quizmasters can use an AI assistant. The quizmaster’s message and, if ticked, the open quiz (without media addresses) are sent to an Azure OpenAI model. The conversation stays in the browser tab and is not logged by the server; we do keep token counts and usage per account to watch the budget. Do not enter data about players.'],
        },
        {
          heading: 'Help from administrators',
          paragraphs: ['A quizmaster can ask the administrator for help with one quiz. The administrator can then see that quiz and the conversation about it, but never players, evenings or results.'],
        },
        {
          heading: 'Processors and hosting',
          items: [
            'Microsoft Azure: hosting (App Service), storage of sessions, accounts and settings (Table Storage) and sending email (Azure Communication Services Email).',
            'Azure OpenAI: only for the quizmaster assistant. The model runs as a global deployment (Global Standard): a message can be processed in any Azure region in the world, including outside the EU.',
            'Images, audio and video that a quizmaster adds as a link are fetched by your device straight from that website; fragments can come from YouTube. Casting loads Google Cast from Google. Those parties then see, among other things, your IP address.',
            'We use no Google Analytics, advertising pixels or other trackers and load no external fonts.',
          ],
        },
        {
          heading: 'Cookies and local storage',
          paragraphs: ['We set no tracking or advertising cookies. Only necessary storage is used:'],
          items: [
            'a sign-in cookie for quizmasters (HTTPS only, not readable by scripts; expires at most 12 hours after your last use). Administrators sign in through Microsoft, with their own 8-hour sign-in cookie;',
            'local storage: language, light/dark, session keys for players, quizmaster and screen per room, the screen-transition setting, the choice to apply assistant proposals automatically, the start checklist, closed notices, that you already answered the feedback question, and a backup copy of unsaved quiz work (removed after saving, discarding or signing out);',
            'tab storage: the assistant conversation, the progress of the start guide and checklist per room, keys from a pairing link, your submitted answers, that your screen may stay awake and a duck badge. It disappears when you close the tab.',
          ],
        },
        {
          heading: 'Retention',
          items: [
            'Finished sessions, with players and photos: 90 days. Abandoned sessions: 7 days after the last activity. A quizmaster can delete a session sooner.',
            'Anonymous feedback: 90 days.',
            'Unconfirmed account requests: removed after 14 days. Confirmation links work for seven days.',
            'News and account addresses: see above.',
          ],
        },
        {
          heading: 'Your rights',
          paragraphs: ['You can ask for access to, correction or deletion of your data, object to processing and lodge a complaint with your data protection authority. You delete an email address for news or account interest yourself with the link in those emails. Quizmasters ask the administrator to delete their account. For data from a quiz, ask the quizmaster, who can delete sessions, or use the contact page.'],
        },
        { heading: 'Children and 18+', paragraphs: ['The social edition is for adults only (18+). For younger players, parental consent and the quizmaster’s role still need legal review.'] },
        { heading: 'Legal bases', paragraphs: ['The legal basis for each purpose (such as consent, performing the service and legitimate interest) will be set during the legal review and added here.'] },
      ],
    },
    voorwaarden: {
      title: 'House rules and terms',
      description: 'Draft: the house rules and terms for participants and quizmasters of Roundmates, the quiz for your own group on TV and phones.',
      intro: 'Roundmates is meant for a pleasant evening with your own group. These rules help keep it that way.',
      sections: [
        { heading: 'For everyone', items: ['Be kind to each other and do not use hurtful, discriminatory or unlawful content.', 'Use a name your group is comfortable with and do not share sensitive personal data in answers, names or free text.', 'Do not try to disrupt or abuse the service.'] },
        { heading: 'Participants', items: ['You join voluntarily. A profile photo is optional; only use a photo you know you may use.', 'You get access to a room with a code or QR code from the quizmaster. Do not share that code outside the group.'] },
        { heading: 'Quizmasters', items: ['An account is approved by hand and can be revoked. Keep your sign-in details private.', 'You are responsible for the questions, photos and links in your quizzes. Only add memory photos with permission from the people in them.', 'You moderate suggested open answers before they are shown.', 'You decide whether an evening is anonymous and can delete a session.', 'The social edition (18+) is for adults only; alcohol is never required and there are no drinking penalties.'] },
        { heading: 'Assistant', paragraphs: ['Assistant proposals can contain mistakes. Check them before you use a quiz. The assistant saves or publishes nothing by itself.'] },
        { heading: 'Availability and liability', paragraphs: ['Roundmates is a service under development. We aim for a working service but cannot guarantee uninterrupted availability or stored data. Export quizzes and results you want to keep. The correct wording on liability and applicable law will be added during the legal review.'] },
        { heading: 'Changes', paragraphs: ['We may change this text. The date at the top shows when that last happened.'] },
      ],
    },
    contact: {
      title: 'Contact and requests',
      description: 'How to reach Roundmates, have your data deleted, unsubscribe from news, request a quizmaster account or report a problem.',
      intro: 'This is how to get in touch with Roundmates and how to handle requests about your data.',
      sections: [
        { heading: 'Deleting data or unsubscribing', items: ['To delete your email address or unsubscribe from news: use the link at the bottom of the emails about news or account interest.', 'For data from a quiz (name, photo, answers): ask the quizmaster of that evening to delete the session.', 'Quizmasters delete sessions and quizzes themselves in their dashboard. To have your account deleted, ask the administrator through ‘ask for help’ on a quiz.'] },
        { heading: 'Requesting a quizmaster account', paragraphs: ['Use the request form on the sign-in page. Requests are reviewed by hand.'] },
        { heading: 'Help and reports', paragraphs: ['Quizmasters can send feedback and ask the administrator for help from their library. A general contact address for privacy questions or reports about a quiz is still being prepared; it will be added here as soon as it is known.'] },
      ],
    },
  },
  es: {
    privacy: {
      title: 'Declaración de privacidad',
      description: 'Borrador: qué datos trata Roundmates, para qué, cuánto tiempo los conserva, qué servicios usa y cómo puedes pedir que se borren.',
      intro: 'Roundmates es un concurso para tu propio grupo en la tele y en el móvil. Aquí ves qué datos se tratan en cada parte.',
      sections: [
        { heading: 'Quién es el responsable', paragraphs: ['El administrador de Roundmates es responsable del tratamiento en este sitio. El nombre y los datos completos del responsable se añadirán. Un anfitrión que organiza una velada decide qué preguntas y fotos incluye en un concurso.'] },
        {
          heading: 'Jugar como participante',
          paragraphs: ['Para entrar no hace falta cuenta. Eliges un nombre y un avatar; una foto o selfi es opcional.'],
          items: [
            'Nombre (de 1 a 24 caracteres), avatar y, si quieres, una foto de perfil pequeña. La foto se reduce en tu navegador a 128 píxeles como máximo, sin metadatos de la cámara, y solo se guarda con la sesión.',
            'Tus respuestas y votos, puntos, equipo y comodín. En una sesión anónima no se guarda quién votó qué: ese vínculo se descarta tras puntuar.',
            'Una clave de sesión en el almacenamiento local de tu navegador, para volver a la misma sala tras recargar.',
            'Los anfitriones pueden añadir fotos de recuerdos a un concurso. Los participantes y las pantallas vinculadas ven la foto cuando se abre su pregunta.',
          ],
        },
        {
          heading: 'Anfitriones y administradores',
          paragraphs: ['Los anfitriones se aprueban manualmente. Para una solicitud y una cuenta tratamos:'],
          items: [
            'nombre de anfitrión, nombre visible y el motivo de tu solicitud;',
            'tu correo electrónico (obligatorio para solicitar), su verificación y el estado del envío; el administrador puede ver esa dirección. De tu contraseña solo guardamos un hash;',
            'tus concursos, plantillas, resultados y comentarios; se eliminan al borrar la cuenta.',
          ],
        },
        {
          heading: 'Opinión tras la partida',
          paragraphs: ['Después del concurso puedes dar tu opinión de forma voluntaria y anónima. Guardamos el rol, el idioma, tus respuestas y el texto libre, sin código de sala, nombre, correo, dirección IP ni datos del navegador. Por eso una fila no se puede vincular a una velada ni a una persona. Estas opiniones se borran a los 90 días. No escribas datos personales en el texto libre.'],
        },
        {
          heading: 'Novedades e interés en una cuenta por correo',
          paragraphs: ['En el sitio y tras un concurso puedes dejar opcionalmente tu correo para recibir novedades, consejos y ofertas o por interés en una futura cuenta. Esto es independiente del concurso y del anfitrión. Para las novedades enviamos primero un correo de confirmación (doble confirmación). Los correos sobre novedades e interés en una cuenta incluyen enlaces para confirmar, darte de baja o borrar todos tus datos. Las suscripciones confirmadas se conservan hasta que te des de baja o borres tus datos; una dirección guardada solo por interés en una cuenta caduca tras dos años sin actividad.'],
        },
        {
          heading: 'Asistente para anfitriones',
          paragraphs: ['Los anfitriones con sesión iniciada pueden usar un asistente de IA. El mensaje del anfitrión y, si lo marca, el concurso abierto (sin direcciones de medios) se envían a un modelo de Azure OpenAI. La conversación permanece en la pestaña del navegador y el servidor no la registra; sí guardamos el número de tokens y el uso por cuenta para vigilar el presupuesto. No introduzcas datos de los participantes.'],
        },
        {
          heading: 'Ayuda de los administradores',
          paragraphs: ['Un anfitrión puede pedir ayuda al administrador con un concurso. El administrador podrá ver ese concurso y la conversación sobre él, pero nunca participantes, veladas ni resultados.'],
        },
        {
          heading: 'Encargados y alojamiento',
          items: [
            'Microsoft Azure: alojamiento (App Service), almacenamiento de sesiones, cuentas y ajustes (Table Storage) y envío de correo (Azure Communication Services Email).',
            'Azure OpenAI: solo para el asistente de anfitriones. El modelo funciona como implementación global (Global Standard): un mensaje puede procesarse en cualquier región de Azure del mundo, también fuera de la UE.',
            'Las imágenes, el audio y el vídeo que un anfitrión añade como enlace los descarga tu dispositivo directamente de ese sitio; los fragmentos pueden venir de YouTube. Al enviar a la tele con Cast se carga Google Cast de Google. Esos proveedores ven, entre otras cosas, tu dirección IP.',
            'No usamos Google Analytics, píxeles publicitarios ni otros rastreadores, y no cargamos tipografías externas.',
          ],
        },
        {
          heading: 'Cookies y almacenamiento local',
          paragraphs: ['No colocamos cookies de seguimiento ni publicitarias. Solo se usa almacenamiento necesario:'],
          items: [
            'una cookie de inicio de sesión para anfitriones (solo HTTPS, no legible por scripts; caduca como máximo 12 horas después de tu último uso). Los administradores inician sesión con Microsoft, con su propia cookie de 8 horas;',
            'almacenamiento local: idioma, claro/oscuro, claves de sesión de participantes, anfitrión y pantalla por sala, el ajuste de transiciones de pantalla, la elección de aplicar automáticamente las propuestas del asistente, la lista de inicio, avisos cerrados, que ya respondiste a la pregunta de opinión y una copia de seguridad del trabajo sin guardar (se borra al guardar, descartar o cerrar sesión);',
            'almacenamiento de pestaña: la conversación con el asistente, el progreso de la guía de inicio y la lista de comprobación por sala, claves de un enlace de emparejamiento, tus respuestas enviadas, que la pantalla puede seguir encendida y una insignia de pato. Desaparece al cerrar la pestaña.',
          ],
        },
        {
          heading: 'Plazos de conservación',
          items: [
            'Sesiones terminadas, con participantes y fotos: 90 días. Sesiones abandonadas: 7 días tras la última actividad. Un anfitrión puede borrar una sesión antes.',
            'Opiniones anónimas: 90 días.',
            'Solicitudes de cuenta sin confirmar: se eliminan a los 14 días. Los enlaces de confirmación funcionan siete días.',
            'Direcciones para novedades y cuentas: ver arriba.',
          ],
        },
        {
          heading: 'Tus derechos',
          paragraphs: ['Puedes pedir acceso, rectificación o supresión de tus datos, oponerte al tratamiento y presentar una reclamación ante tu autoridad de protección de datos. Tú mismo borras un correo de novedades o interés en una cuenta con el enlace de esos correos. Los anfitriones piden al administrador que borre su cuenta. Para datos de un concurso, pídeselo al anfitrión, que puede borrar sesiones, o usa la página de contacto.'],
        },
        { heading: 'Menores y 18+', paragraphs: ['La edición social es solo para adultos (18+). Para participantes más jóvenes, el consentimiento de los padres y el papel del anfitrión aún requieren revisión legal.'] },
        { heading: 'Bases jurídicas', paragraphs: ['La base jurídica de cada finalidad (como consentimiento, prestación del servicio e interés legítimo) se fijará en la revisión legal y se añadirá aquí.'] },
      ],
    },
    voorwaarden: {
      title: 'Normas y condiciones',
      description: 'Borrador: las normas y condiciones para participantes y anfitriones de Roundmates, el concurso para tu propio grupo en la tele y el móvil.',
      intro: 'Roundmates está pensado para una velada agradable con tu propio grupo. Estas normas ayudan a que siga siéndolo.',
      sections: [
        { heading: 'Para todos', items: ['Sed amables y no uses contenido ofensivo, discriminatorio o ilegal.', 'Usa un nombre con el que tu grupo se sienta cómodo y no compartas datos personales sensibles en respuestas, nombres o texto libre.', 'No intentes perturbar ni abusar del servicio.'] },
        { heading: 'Participantes', items: ['Participas voluntariamente. La foto de perfil es opcional; usa solo una foto que sepas que puedes usar.', 'Accedes a una sala con un código o QR del anfitrión. No compartas ese código fuera del grupo.'] },
        { heading: 'Anfitriones', items: ['Una cuenta se aprueba manualmente y puede revocarse. Mantén en privado tus datos de acceso.', 'Eres responsable de las preguntas, fotos y enlaces de tus concursos. Añade fotos de recuerdos solo con permiso de las personas que salen.', 'Moderas las respuestas abiertas propuestas antes de mostrarlas.', 'Decides si una velada es anónima y puedes borrar una sesión.', 'La edición social (18+) es solo para adultos; el alcohol nunca es obligatorio y no hay castigos de bebida.'] },
        { heading: 'Asistente', paragraphs: ['Las propuestas del asistente pueden contener errores. Revísalas antes de usar un concurso. El asistente no guarda ni publica nada por sí solo.'] },
        { heading: 'Disponibilidad y responsabilidad', paragraphs: ['Roundmates es un servicio en desarrollo. Aspiramos a un servicio que funcione, pero no podemos garantizar disponibilidad ininterrumpida ni la conservación de los datos. Exporta los concursos y resultados que quieras conservar. La redacción correcta sobre responsabilidad y ley aplicable se añadirá en la revisión legal.'] },
        { heading: 'Cambios', paragraphs: ['Podemos modificar este texto. La fecha de arriba muestra cuándo ocurrió por última vez.'] },
      ],
    },
    contact: {
      title: 'Contacto y solicitudes',
      description: 'Cómo contactar con Roundmates, borrar tus datos, darte de baja de las novedades, pedir una cuenta de anfitrión o avisar de un problema.',
      intro: 'Así puedes ponerte en contacto con Roundmates y gestionar solicitudes sobre tus datos.',
      sections: [
        { heading: 'Borrar datos o darte de baja', items: ['Para borrar tu correo o darte de baja de las novedades: usa el enlace al final de los correos sobre novedades o interés en una cuenta.', 'Para datos de un concurso (nombre, foto, respuestas): pide al anfitrión de esa velada que borre la sesión.', 'Los anfitriones borran ellos mismos sesiones y concursos en su panel. Para borrar tu cuenta, pídeselo al administrador con «pedir ayuda» en un concurso.'] },
        { heading: 'Pedir una cuenta de anfitrión', paragraphs: ['Usa el formulario de solicitud de la página de inicio de sesión. Las solicitudes se revisan manualmente.'] },
        { heading: 'Ayuda y avisos', paragraphs: ['Los anfitriones pueden enviar comentarios y pedir ayuda al administrador desde su biblioteca. Una dirección de contacto general para preguntas de privacidad o avisos sobre un concurso aún está en preparación; se añadirá aquí en cuanto se conozca.'] },
      ],
    },
  },
};
