# Quiz in Excel or CSV

Quizmasters can fill in a whole quiz in a spreadsheet and import it, export any quiz they own as a spreadsheet, and ask Assistmate to check a file. Everything runs in the browser; the file is never uploaded to the server. Only the finished quiz goes through the normal import endpoint, so the server validation is unchanged.

## Where it lives

- **Quizbibliotheek → Quiz invullen in Excel of CSV** (`#quiz-spreadsheet`): download the template (Excel `.xlsx` or CSV, in Dutch, English or Spanish), upload a file, review what was read and create a draft.
- **Card menu → Download als Excel / Download als CSV**: exports an existing quiz in the same layout, ready to edit and import again. Only for quizzes you own, not those shared with you.
- **Assistmate → Excel of CSV laten controleren** (paperclip): reads a file in the browser, shows the same check and offers **Openen als concept** or **Openen en feedback vragen**. Assistmate then receives a short message (at most 1,900 characters) and the opened draft as context, never the file itself. The check result itself is a local message and is not sent to the model.

The import always makes a **draft**. Nothing is published, and the quizmaster can edit the title and language in the preview before creating it.

## The Excel file

| Sheet | Purpose |
| --- | --- |
| Lees mij / Read me / Léeme | Steps, the question types and the limits, in the file language |
| Quiz / Quiz / Concurso | Title, language, theme, anonymous voting, host votes, double finale, jokers and teams (drop-downs where it helps) |
| Vragen / Questions / Preguntas | One row per question, with 25 empty rows in the template |
| Voorbeeld / Example / Ejemplo | A filled example (template only) |
| Lijsten / Lists / Listas | Hidden lists that feed the drop-downs |

Columns of the question sheet: round, round description, round multiplier (1–5), question, type, answers 1…N, correct answer, seconds, double points, unanimity bonus, speed bonus, mini-game, difficulty, media link, media type, media description and music start point. A new round starts when the round name changes; an empty round cell continues the round above. The correct answer may be the answer text or its number.

The workbook is plain OOXML written and read with `fflate` (no spreadsheet library, so no extra audit surface). Drop-downs and number limits are real Excel data validation. It was checked with openpyxl; it has not been opened in desktop Excel, so open a downloaded file once before a big event.

## The CSV file

The CSV holds the question sheet only. It uses the layout of the file language: `;` for Dutch and Spanish (what Excel expects there) and `,` for English, with a UTF-8 byte order mark so Excel shows accents correctly. On import the delimiter is detected, UTF-8 and Windows-1252 (ANSI) are both accepted, and quoted cells with line breaks work. Title, theme and the other settings are not in a CSV; the title comes from the preview field and the defaults apply.

## Reading rules

The importer reads what it can and reports the rest instead of rejecting the whole file. Headers are recognised in Dutch, English and Spanish (and a few common variations), the type column accepts the names in any of the three languages, and yes/no accepts `ja/nee`, `yes/no`, `sí/no`, `x`, `1/0`, `true/false` and similar. Each finding in the issue list names the row.

- A row that cannot become a valid question is **skipped** and reported as an error, for example a mini-game row with an unknown or missing game.
- A problem that can be repaired is **fixed with a warning**: duplicate answers and answers beyond the limit are dropped, over-long text is shortened, a time outside its range is clamped, an unknown type is guessed from the answers, a poll with answers typed as "majority" becomes a poll, and a trivia answer that is missing from the answers is added. A correct answer may be given as the answer text or as its number or letter.
- A question without text, a trivia question without a correct answer, or a poll with one answer stays in the draft with a warning. Drafts allow this; publishing does not.
- Spreadsheet formulas are never evaluated: for `.xlsx` only the stored values count. CSV exports put an apostrophe in front of a cell that starts with `=`, `+`, `-` or `@` so a spreadsheet program shows it as text, and the import removes that apostrophe again.

Limits: 2 MB per file, at most 12 rounds, 60 questions, 12 answers per question, text of 160 characters and answers of 50. Legacy `.xls` files are refused with a hint to save as `.xlsx` or CSV.

## Not in the file

Memory photos, lobby music, the bonus finale, the social (borrel) mode and its mood, answer and reveal styles, the mascot, reactions, per-question anonymous results and excluded names are set in the editor. A CSV does not carry the quiz settings either. Exporting a quiz with memory photos says how many were left out.

## Code

- `client/src/xlsxFile.ts` and `csvFile.ts` read and write the two formats.
- `client/src/spreadsheetText.ts` holds the file texts per language (headers, type names, the read-me sheet and the example).
- `client/src/quizSpreadsheet.ts` maps between a `Quiz` and the grid (`buildTemplateXlsx`, `buildQuizXlsx`, `parseQuizFile`, `feedbackPrompt`, …) and is loaded on demand, so it is not in the main bundle.
- `client/src/SpreadsheetImport.tsx` is the library panel; `Assistant.tsx` has the attach flow.
- `tests/spreadsheet.spec.ts` covers the round trip, messy files, the assistant flow and small screens.
