import { useEffect, useId, useRef, useState } from 'react';
import { errorMessage, type MiniGameDefinition, type Quiz } from './api';
import { language, tr, type Language } from './language';
import type { ParsedQuiz } from './quizSpreadsheet';
import './spreadsheet.css';

const languages: [Language, string][] = [['nl', 'Nederlands'], ['en', 'English'], ['es', 'Español']];
const shownIssues = 6;

// Loaded on first use: the spreadsheet code (and its zip library) is only needed by hosts who work with files.
const spreadsheets = () => import('./quizSpreadsheet');

export function SpreadsheetImport({ miniGames, busy, assistant, onCreate }: {
  miniGames: MiniGameDefinition[]; busy: boolean; assistant: boolean;
  onCreate: (quiz: Quiz, ask?: string) => Promise<boolean>;
}) {
  const id = useId();
  const [fileLanguage, setFileLanguage] = useState<Language>(language);
  const [parsed, setParsed] = useState<ParsedQuiz | null>(null);
  const [fileName, setFileName] = useState('');
  const [title, setTitle] = useState('');
  const [quizLanguage, setQuizLanguage] = useState<Language>(language);
  const [showAll, setShowAll] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const disabled = busy || working;
  const result = useRef<HTMLParagraphElement>(null);
  const check = useRef<HTMLElement>(null);
  useEffect(() => {
    const target = error ? result.current : check.current;
    target?.scrollIntoView({ block: 'center' });
    if (error) target?.focus();
  }, [error, parsed]);
  const errors = parsed?.issues.filter(issue => issue.level === 'error').length ?? 0;
  const notes = (parsed?.issues.length ?? 0) - errors;
  const shown = parsed ? showAll ? parsed.issues : parsed.issues.slice(0, shownIssues) : [];

  async function download(format: 'xlsx' | 'csv') {
    setError('');
    try { (await spreadsheets()).downloadTemplate(format, fileLanguage, miniGames); }
    catch (reason) { setError(errorMessage(reason)); }
  }

  async function read(file: File) {
    setError('');
    setParsed(null);
    setWorking(true);
    try {
      const { readSpreadsheetFile } = await spreadsheets();
      const result = await readSpreadsheetFile(file, miniGames, language);
      setParsed(result);
      setFileName(file.name);
      setTitle(result.quiz.title);
      setQuizLanguage(result.language);
      setShowAll(false);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setWorking(false); }
  }

  async function create(ask: boolean) {
    if (!parsed) return;
    setWorking(true);
    try {
      const prompt = ask ? (await spreadsheets()).feedbackPrompt(parsed) : undefined;
      if (await onCreate({ ...parsed.quiz, title: title.trim(), language: quizLanguage }, prompt)) setParsed(null);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setWorking(false); }
  }

  return <details className="mt-4 spreadsheet" id="quiz-spreadsheet">
    <summary>{tr('Quiz invullen in Excel of CSV', 'Fill in a quiz in Excel or CSV', 'Rellenar un concurso en Excel o CSV')}</summary>
    <p className="muted">{tr('Vul je rondes en vragen in een spreadsheet in en lees het bestand weer in. Je ziet eerst een controle, daarna wordt er een concept gemaakt dat je nog kunt aanpassen.',
      'Fill in your rounds and questions in a spreadsheet and read the file back in. You first see a check, then a draft is made that you can still adjust.',
      'Rellena tus rondas y preguntas en una hoja de cálculo y vuelve a leer el archivo. Primero verás una comprobación y luego se crea un borrador que aún puedes ajustar.')}</p>
    <div className="spreadsheet-steps">
      <section className="spreadsheet-step" aria-labelledby={`${id}-download`}>
        <h2 id={`${id}-download`}><span aria-hidden="true">1</span> {tr('Download het sjabloon', 'Download the template', 'Descarga la plantilla')}</h2>
        <label>{tr('Taal van het bestand', 'File language', 'Idioma del archivo')}
          <select value={fileLanguage} onChange={event => setFileLanguage(event.target.value as Language)}>
            {languages.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <div className="actions">
          <button type="button" className="button primary" disabled={disabled} onClick={() => void download('xlsx')}>{tr('Excel-sjabloon (.xlsx)', 'Excel template (.xlsx)', 'Plantilla de Excel (.xlsx)')}</button>
          <button type="button" className="button" disabled={disabled} onClick={() => void download('csv')}>{tr('CSV-sjabloon', 'CSV template', 'Plantilla CSV')}</button>
        </div>
        <p className="muted">{tr('Het Excel-sjabloon heeft keuzelijsten, een uitleg en een voorbeeldquiz. Download een quiz die je al hebt via ⋯ bij de quiz om die in een spreadsheet te bewerken.',
          'The Excel template has drop-down lists, instructions and an example quiz. Download a quiz you already have with ⋯ on the quiz to edit it in a spreadsheet.',
          'La plantilla de Excel tiene listas desplegables, instrucciones y un concurso de ejemplo. Descarga un concurso que ya tengas con ⋯ en el concurso para editarlo en una hoja de cálculo.')}</p>
      </section>
      <section className="spreadsheet-step" aria-labelledby={`${id}-upload`}>
        <h2 id={`${id}-upload`}><span aria-hidden="true">2</span> {tr('Upload je bestand', 'Upload your file', 'Sube tu archivo')}</h2>
        <label>{tr('Ingevuld bestand (.xlsx of .csv, maximaal 2 MB)', 'Filled-in file (.xlsx or .csv, at most 2 MB)', 'Archivo rellenado (.xlsx o .csv, máximo 2 MB)')}
          <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={disabled} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void read(file);
          }} />
        </label>
        {working && !parsed && <p className="muted" role="status">{tr('Bestand wordt gecontroleerd…', 'Checking the file…', 'Comprobando el archivo…')}</p>}
      </section>
    </div>
    {error && <p className="error" role="alert" tabIndex={-1} ref={result}>{error}</p>}
    {parsed && <section className="spreadsheet-preview" ref={check} aria-labelledby={`${id}-check`}>
      <h3 id={`${id}-check`}>{tr('Controle van', 'Check of', 'Comprobación de')} {fileName}</h3>
      <p role="status">
        {tr(`${parsed.rounds} rondes · ${parsed.questions} vragen`, `${parsed.rounds} rounds · ${parsed.questions} questions`, `${parsed.rounds} rondas · ${parsed.questions} preguntas`)}
        {errors > 0 && ` · ${tr(`${errors} overgeslagen`, `${errors} skipped`, `${errors} omitidas`)}`}
        {notes > 0 && ` · ${tr(`${notes} opmerkingen`, `${notes} notes`, `${notes} notas`)}`}
        {parsed.issues.length === 0 && ` · ${tr('geen problemen gevonden', 'no problems found', 'no se encontraron problemas')}`}
      </p>
      {parsed.issues.length > 0 && <>
        <ul className="spreadsheet-issues">{shown.map((issue, index) => <li key={index} data-level={issue.level}>
          <strong>{issue.level === 'error' ? tr('Overgeslagen', 'Skipped', 'Omitida') : tr('Let op', 'Note', 'Atención')}</strong>{' '}
          {issue.row ? `${tr('Rij', 'Row', 'Fila')} ${issue.row}: ` : ''}{issue.text}
        </li>)}</ul>
        {parsed.issues.length > shownIssues && <button type="button" className="button" aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>
          {showAll ? tr('Toon minder', 'Show fewer', 'Mostrar menos') : tr(`Toon alle ${parsed.issues.length} meldingen`, `Show all ${parsed.issues.length} notes`, `Mostrar las ${parsed.issues.length} notas`)}
        </button>}
      </>}
      <div className="spreadsheet-fields">
        <label>{tr('Titel van de quiz', 'Quiz title', 'Título del concurso')}
          <input value={title} maxLength={70} aria-invalid={!title.trim()} onChange={event => setTitle(event.target.value)} />
        </label>
        <label>{tr('Taal van de quiz', 'Quiz language', 'Idioma del concurso')}
          <select value={quizLanguage} onChange={event => setQuizLanguage(event.target.value as Language)}>
            {languages.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
      </div>
      <div className="actions">
        <button type="button" className="button primary" disabled={disabled || !title.trim()} onClick={() => void create(false)}>{tr('Maak concept', 'Create draft', 'Crear borrador')}</button>
        {assistant && <button type="button" className="button" disabled={disabled || !title.trim()} onClick={() => void create(true)}>
          {tr('Maak concept en vraag Assistmate om feedback', 'Create draft and ask Assistmate for feedback', 'Crear borrador y pedir comentarios a Assistmate')}
        </button>}
        <button type="button" className="button" disabled={disabled} onClick={() => setParsed(null)}>{tr('Annuleren', 'Cancel', 'Cancelar')}</button>
      </div>
      <p className="muted">{tr('Er wordt niets gepubliceerd. Je kunt het concept daarna nog aanpassen in de editor.', 'Nothing is published. You can still adjust the draft in the editor afterwards.', 'No se publica nada. Después aún puedes ajustar el borrador en el editor.')}</p>
    </section>}
  </details>;
}
