// A tiny stand-in for the Azure OpenAI chat completions endpoint, used only by the Playwright suite.
// The last user message picks the behaviour: DRAFT, INVALID, REVISE, REVISEBAD (a revision that is repaired after a rejection),
// ERROR, SLOW, HEAVY (a very large token bill), CONTEXT, or an echo.
// Two more triggers exercise the tools that only administrators get. "TOOL <name> <json arguments>" makes the model call that one
// tool and "TOOLS [{name, arguments}, ...]" makes it call several tools in one turn (so one billed request checks many cases).
// Afterwards the model only says which tools it used; every request record carries what the server answered to those tool calls,
// so tests can read the exact tool results.
import { createServer } from 'node:http';

const port = Number(process.argv[2]);
const requests = [];
const adminTools = new Set(['admin_overview', 'list_quizmasters', 'list_support_quizzes', 'read_support_quiz', 'propose_admin_action']);
const oneTool = /^TOOL (\w+)(?: (\{[\s\S]*\}))?\s*$/;
const manyTools = /^TOOLS (\[[\s\S]*\])\s*$/;

const quiz = (correctAnswer) => JSON.stringify({
  title: 'Mock verjaardagsquiz',
  rounds: [
    {
      name: 'Opwarmer',
      description: 'Rustig beginnen',
      multiplier: 1,
      questions: [
        { text: 'Wie komt altijd te laat?', mode: 'majority' },
        { text: 'Hoeveel poten heeft een spin?', mode: 'trivia', answers: ['6', '8', '10'], correctAnswer },
        { text: 'Zet de seizoenen op volgorde', mode: 'ranking', answers: ['Lente', 'Zomer', 'Herfst'] },
      ],
    },
    {
      name: 'Spelletjes',
      description: 'Even bewegen',
      multiplier: 2,
      questions: [{ text: 'Stop de klok', mode: 'minigame', miniGame: 'clock', miniGameDifficulty: 'easy' }],
    },
  ],
});

// Changes to the quiz that assistant.spec.ts opens in the editor, as edit_quiz operations: question `first` gets new wording and more
// time, question 2 a fourth answer, question 3 is dropped and a new question joins round 1. Round 2 stays as it is. A question
// number that does not exist makes the server reject the edit.
const changes = (first) => JSON.stringify({
  operations: [
    { op: 'update_question', question: first, fields: { text: 'Welk dier maakt dit geluid?', seconds: 30 } },
    { op: 'update_question', question: 2, fields: { answers: ['4', '6', '8', '10'], correctAnswer: '8' } },
    { op: 'remove_question', question: 3 },
    { op: 'add_question', round: 1, fields: { text: 'Hoeveel hartjes heeft een octopus?', mode: 'trivia', answers: ['1', '2', '3'], correctAnswer: '3' } },
  ],
});

const usage = { prompt_tokens: 120, completion_tokens: 40, completion_tokens_details: { reasoning_tokens: 0 } };
const reply = (message) => ({ choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: 'stop' }], usage });
const text = (content) => reply({ content });
const calls = (list) => reply({
  content: null,
  tool_calls: list.map(({ name, arguments: args }, index) => ({
    id: `call_mock_${index}`, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args ?? {}) },
  })),
});
const call = (name, args) => calls([{ name, arguments: args }]);
const proposal = (args) => call('propose_quiz', args);
const revision = (args) => call('edit_quiz', args);

// The tool calls of the model's latest turn together with the results the server gave, in the order they were made.
function answered(messages) {
  const turn = messages.findLastIndex(message => message.role === 'assistant' && message.tool_calls?.length);
  if (turn < 0) return [];
  return messages[turn].tool_calls.map(item => ({
    name: item.function.name,
    arguments: item.function.arguments,
    result: String(messages.slice(turn + 1).find(message => message.tool_call_id === item.id)?.content ?? ''),
  }));
}

function answer(body) {
  const messages = body.messages ?? [];
  const last = messages.at(-1);
  const system = messages.filter(message => message.role === 'system');
  const language = /Answer in (\w+)/.exec(system[0]?.content ?? '')?.[1] ?? 'Dutch';
  if (last.role === 'tool') {
    const tools = answered(messages).map(item => item.name);
    if (tools.length > 0 && tools.every(name => adminTools.has(name))) return text(`Klaar met ${tools.join(', ')} (${language}).`);
    if (last.content.startsWith('The quiz was rejected')) return proposal(quiz('8'));
    if (last.content.startsWith('The revision was rejected')) return revision(changes(1));
    if (last.content.startsWith('The edit passed')) return text(`Klaar! De wijzigingen staan in de editor (${language}).`);
    return last.content.startsWith('The revision passed')
      ? text(`Klaar! Dit zijn de wijzigingen (${language}). Er is nog niets opgeslagen.`)
      : text(`Klaar! Dit is je concept (${language}). Controleer de feiten voordat je publiceert.`);
  }
  const question = last.content ?? '';
  const one = oneTool.exec(question);
  if (one) return call(one[1], one[2] ?? '{}');
  const many = manyTools.exec(question);
  if (many) return calls(JSON.parse(many[1]));
  if (question.includes('HEAVY')) return { ...text('Een uitgebreid antwoord.'), usage: { prompt_tokens: 20000, completion_tokens: 5000 } };
  if (question.includes('INVALID')) return proposal(quiz('twaalf'));
  if (question.includes('DRAFT')) return proposal(quiz('8'));
  if (question.includes('REVISEBAD')) return revision(changes(99));
  if (question.includes('REVISE')) return revision(changes(1));
  if (question.includes('CONTEXT')) {
    const open = system.find(message => message.content.startsWith('The quiz currently open'));
    return text(`De geopende quiz heet ${open?.content.match(/^Quiz "([^"]*)"/m)?.[1] ?? 'onbekend'}.`);
  }
  return text(`**Antwoord** in ${language}:\n- eerste tip\n- tweede tip\n\nJe vroeg: ${question}`);
}

createServer((request, response) => {
  const chunks = [];
  request.on('data', chunk => chunks.push(chunk));
  request.on('end', async () => {
    if (request.method === 'GET' && request.url === '/__requests') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(requests));
      return;
    }
    if (request.method === 'POST' && request.url === '/__reset') {
      requests.length = 0;
      response.writeHead(204).end();
      return;
    }
    if (request.method !== 'POST' || request.url !== '/openai/v1/chat/completions') {
      response.writeHead(404).end();
      return;
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    requests.push({
      authorization: request.headers.authorization ?? null, model: body.model, reasoning: body.reasoning_effort,
      maxTokens: body.max_completion_tokens, toolChoice: body.tool_choice, tools: (body.tools ?? []).map(tool => tool.function.name),
      toolResults: answered(body.messages),
      messages: body.messages.map(message => ({ role: message.role, content: String(message.content ?? '') })),
    });
    const last = body.messages.at(-1);
    if (last.role === 'user' && last.content.includes('SLOW')) await new Promise(resolve => setTimeout(resolve, 1500));
    if (last.role === 'user' && last.content.includes('ERROR')) {
      response.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'model exploded' } }));
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer(body)));
  });
}).listen(port, '127.0.0.1');
