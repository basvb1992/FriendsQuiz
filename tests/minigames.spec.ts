import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect,test,type Page } from '@playwright/test';
import type { Game,MiniGameDefinition,Quiz,RoomAccess,SavedQuiz } from '../client/src/api';

const csrf={ 'X-FriendsQuiz-Request': '1' };
const headers=(token: string) => ({ ...csrf,'X-FriendsQuiz-Room': token });

test('mini-game engine handles pause, persistence, exact deadlines and private scoring',() => {
  test.setTimeout(120_000);
  const output=execFileSync('dotnet',['run','--project',path.join('tests','engine'),
    '--artifacts-path',path.join('.artifacts','engine')],{ encoding: 'utf8' });
  expect(output).toContain('Engine checks passed:');
});

async function signIn(page: Page) {
  expect((await page.request.post('/api/host/login',{
    headers: csrf,data: { key: process.env.FRIENDSQUIZ_E2E_HOST_KEY },
  })).status()).toBe(204);
}

test('all ten mini-games are playable on mobile and combine with questions, teams and jokers',async ({ page,browser,baseURL }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const catalogResponse=await page.request.get('/api/host/minigames');
  expect(catalogResponse.ok()).toBe(true);
  const catalog: MiniGameDefinition[]=await catalogResponse.json();
  expect(catalog).toHaveLength(10);
  const quiz: Quiz={
    title: 'Roundmates mixed rehearsal',theme: 'neon',draft: false,anonymous: true,hostVotes: false,
    doubleFinale: true,jokers: true,teams: ['A','B'],rounds: [{
      name: 'Party',description: '',multiplier: 2,
      questions: [...catalog.map(game => ({
        text: game.name,mode: 'minigame' as const,miniGame: game.id,
        seconds: 120,doublePoints: false,unanimityBonus: false,answers: [],excludedNames: []
      })),
      {
        text: 'Echte vraag',mode: 'trivia',correctAnswer: 'A',seconds: 120,doublePoints: false,
        unanimityBonus: false,answers: ['A','B'],excludedNames: []
      }],
    }],
  };
  const savedResponse=await page.request.post('/api/host/quizzes',{ headers: csrf,data: quiz });
  expect(savedResponse.ok()).toBe(true);
  const saved: SavedQuiz=await savedResponse.json();
  const room: RoomAccess=await (await page.request.post(`/api/host/quizzes/${saved.id}/play`,{ headers: csrf })).json();
  const contexts=await Promise.all(Array.from({ length: 2 },() => browser.newContext({
    baseURL,viewport: { width: 390,height: 844 },isMobile: true,hasTouch: true,
  })));
  try {
    const players=await Promise.all(contexts.map(context => context.newPage()));
    const tokens: string[] = [];
    for(const [index,player] of players.entries()) {
      const response=await player.request.post(`/api/rooms/${room.code}/join`,{ data: { name: index? 'Bram':'Anna' } });
      const { token }=await response.json();
      await player.goto('/?join=1');
      await player.evaluate(({ code,token }) => localStorage.setItem(`friendsquiz:player:${code}`,token),{ code: room.code,token });
      await player.goto(`/?room=${room.code}`);
      await expect(player.getByRole('heading',{ name: 'Je zit aan tafel',exact: false })).toBeVisible();
      tokens.push(token as string);
    }
    const url=`/api/rooms/${room.code}`;
    const read=async (token: string): Promise<Game> => (await page.request.get(url,{ headers: headers(token) })).json();
    const command=async (action: string) => expect((await page.request.post(`${url}/control`,{
      headers: headers(room.hostToken),data: { action },
    })).status()).toBe(204);
    const start=(questionNumber: number) => ({ questionNumber,step: 0,action: 'start' });
    const choose=async (choice: number) => {
      const game=await read(tokens[0]);
      await players[0].locator('.mini-grid .mini-tile').nth(choice).click();
      await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(game.miniGame!.step+1);
    };
    await command('start');
    let total=0;
    for(const [index,definition] of catalog.entries()) {
      await command('open');
      const tv=await read(room.screenToken);
      expect(tv.miniGame).toMatchObject({ stage: 'watch',tiles: null,sequence: null,correct: 0 });
      expect(tv.result).toBeNull();
      expect((await page.request.post(`${url}/minigame`,{
        headers: headers(room.screenToken),data: start(index+1),
      })).status()).toBe(403);
      if(index===0) await players[0].getByRole('checkbox',{ name: /Zet mijn joker in/ }).check();
      await players[0].getByRole('button',{ name: 'Start mijn spel',exact: true }).click();
      await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(1);
      expect((await read(tokens[1])).miniGame).toMatchObject({ stage: 'ready',tiles: null,sequence: null });
      await players[1].getByRole('button',{ name: 'Start mijn spel',exact: true }).click();
      await expect.poll(async () => (await read(tokens[1])).miniGame!.step).toBe(1);
      const fail=definition.id==='banana'||definition.id==='clock'? 'tap':'finish';
      expect((await players[1].request.post(`${url}/minigame`,{
        headers: headers(tokens[1]),data: { questionNumber: index+1,step: 1,action: fail },
      })).status()).toBe(204);
      expect((await players[0].request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: start(index+1),
      })).status()).toBe(409);
      expect((await players[0].request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: { questionNumber: index+2,step: 1,action: 'finish' },
      })).status()).toBe(409);
      const initial=(await read(tokens[0])).miniGame!;
      if(definition.id==='banana') {
        await players[0].getByRole('button',{ name: '🍌 TIK!',exact: true }).click();
      } else if(definition.id==='clock') {
        await players[0].reload();
        await expect(players[0].getByRole('button',{ name: 'STOP — zeven seconden?',exact: true })).toBeVisible();
        await players[0].waitForTimeout(Math.max(0,Date.parse(initial.signalUtc!)-Date.now()));
        await players[0].getByRole('button',{ name: 'STOP — zeven seconden?',exact: true }).click();
      } else if(definition.id==='parade') {
        const sequence=initial.sequence!;
        expect(sequence).toHaveLength(6);
        await players[0].waitForTimeout(Math.max(0,Date.parse(initial.signalUtc!)-Date.now())+50);
        expect((await read(tokens[0])).miniGame!.sequence).toBeNull();
        for(const value of sequence) await choose(value);
      } else if(definition.id==='color') {
        for(let step=0;step<definition.goal;step++) await choose((await read(tokens[0])).miniGame!.ink!);
      } else if(definition.id==='odd'||definition.id==='mole') {
        for(let step=0;step<definition.goal;step++) {
          const tiles=(await read(tokens[0])).miniGame!.tiles!;
          const target=definition.id==='mole'? tiles.findIndex(value => value>=0)
            :tiles.findIndex(value => tiles.filter(other => other===value).length===1);
          await choose(target);
        }
      } else if(definition.id==='socks') {
        const seen=new Map<number,number[]>();
        for(let tile=0;tile<12;tile++) {
          await choose(tile);
          const state=(await read(tokens[0])).miniGame!;
          if(state.stage==='done') break;
          const value=state.tiles![tile];
          seen.set(value,[...seen.get(value)??[],tile]);
          if(state.stage==='cover') await players[0].waitForTimeout(1250);
        }
        for(const [first,second] of seen.values()) {
          const state=(await read(tokens[0])).miniGame!;
          if(state.stage==='done') break;
          if(!state.matched!.includes(first)) { await choose(first); await choose(second); }
        }
      } else if(definition.id==='maze') {
        const directions=mazeRoute(initial.tiles!);
        for(const direction of directions) {
          const step=(await read(tokens[0])).miniGame!.step;
          await players[0].getByRole('button',{ name: ['↑ Omhoog','→ Rechts','↓ Omlaag','← Links'][direction],exact: true }).click();
          await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(step+1);
        }
      } else if(definition.id==='luggage') {
        const sorted=[...initial.tiles!].sort((a,b) => a-b);
        for(const [position,weight] of sorted.entries())
          while(!(await players[0].locator('.mini-luggage li').nth(position).innerText()).includes(`${weight} kg`))
            await players[0].getByRole('button',{ name: `Koffer ${weight} omhoog`,exact: true }).click();
        await players[0].getByRole('button',{ name: 'Koffers insturen',exact: true }).click();
      } else if(definition.id==='sandwich') {
        for(const value of initial.sequence!) await choose(value);
      }
      await expect.poll(async () => (await read(tokens[0])).miniGame!.stage).toBe('done');
      expect((await page.request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: { questionNumber: index+1,step: 1,action: 'finish' },
      })).status()).toBe(409);
      expect(await players[0].evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      expect((await read(room.hostToken)).voteCount).toBe(2);
      await command('close'); await command('reveal');
      const game=await read(tokens[0]);
      const points=index===0? 12:6;
      expect(game.myPoints,definition.id).toBe(points);
      total+=points;
      expect(game.result!.leaderboard.find(row => row.name==='Anna')!.score).toBe(total);
      expect(game.result!.leaderboard.find(row => row.name==='Bram')!.score).toBe(0);
      expect(game.result!.miniGame).toEqual({ participants: 2,completed: 2,points });
      expect((await page.request.post(`${url}/control`,{ headers: headers(room.hostToken),data: { action: 'reveal' } })).status()).toBe(409);
      await command('leaderboard'); await command('next');
    }
    await command('open');
    const trivia=await read(tokens[0]);
    expect((await players[0].request.post(`${url}/vote`,{ headers: headers(tokens[0]),data: { answerId: trivia.answers[0].id } })).status()).toBe(204);
    await command('close'); await command('reveal'); await command('leaderboard'); await command('finish');
    const final=await read(tokens[0]);
    expect(total).toBe(66);
    expect(final.leaderboard!.find(row => row.name==='Anna')!.score).toBe(70);
    expect(final.teamLeaderboard!.find(row => row.name==='A')!.score).toBe(70);
    expect(final.evening).toMatchObject({ questions: 11,votes: 1,points: 70,jokers: 1 });
    expect(final.answerHistory!.filter(question => question.miniGame)).toHaveLength(10);
    await players[0].reload();
    await players[0].getByText('Alle antwoorden terugkijken',{ exact: true }).click();
    await players[0].getByText('1. Banaanreflex',{ exact: true }).click();
    await expect(players[0].getByText('1. Banaanreflex',{ exact: true }).locator('..')).toContainText('12 punten verdiend');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    expect((await page.request.delete(`/api/host/sessions/${room.code}`,{ headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`,{ headers: csrf })).status()).toBe(204);
  }
});

function mazeRoute(walls: number[]): number[] {
  const queue=[{ cell: 0,path: [] as number[] }];
  const visited=new Set([0]);
  while(queue.length) {
    const current=queue.shift()!;
    if(current.cell===24) return current.path;
    for(const [direction,offset] of [-5,1,5,-1].entries()) {
      const next=current.cell+offset;
      if(!(walls[current.cell]&(1<<direction))&&!visited.has(next)) {
        visited.add(next); queue.push({ cell: next,path: [...current.path,direction] });
      }
    }
  }
  throw new Error('Maze has no exit');
}

test('hosts insert and reorder all ten games, and stored templates preserve placement',async ({ page }) => {
  await signIn(page);
  await page.goto('/?host=dashboard');
  await page.getByRole('button',{ name: 'Nieuwe quiz',exact: true }).click();
  await page.getByLabel('Quiztitel',{ exact: true }).fill('Mini-game authoring');
  await page.getByLabel('Rondenaam',{ exact: true }).fill('Onze ronde');
  await page.getByLabel('Vraag 1',{ exact: true }).fill('Wie kent ons?');
  const catalog: MiniGameDefinition[]=await (await page.request.get('/api/host/minigames')).json();
  await page.getByText('Minigame toevoegen · 10',{ exact: true }).click();
  for(const [index,game] of catalog.entries()) {
    await page.getByRole('combobox', { name: 'Spel uit de bibliotheek', exact: true }).selectOption(game.id);
    await page.getByRole('combobox', { name: 'Invoegen op positie', exact: true }).selectOption(index===0? '0':'end');
    await page.getByRole('button',{ name: 'Voeg dit spel toe',exact: true }).click();
  }
  await page.getByRole('button',{ name: 'Vraag omlaag 1',exact: true }).click();
  await expect(page.getByLabel('Vraag 1',{ exact: true })).toHaveValue('Wie kent ons?');
  await expect(page.getByLabel('Vraag 2',{ exact: true })).toHaveValue('Banaanreflex');
  await expect(page.getByRole('combobox', { name: 'Minigame kiezen', exact: true })).toHaveCount(10);
  await page.getByRole('button',{ name: 'Publiceren',exact: true }).click();
  let saved: SavedQuiz|undefined;
  const copies: string[]=[];
  try {
    await expect.poll(async () => {
      const quizzes: SavedQuiz[]=await (await page.request.get('/api/host/quizzes')).json();
      saved=quizzes.find(quiz => quiz.quiz.title==='Mini-game authoring');
      return saved?.quiz.draft;
    }).toBe(false);
    expect(saved!.quiz.rounds[0].questions.map(question => question.miniGame??null)).toEqual([null,...catalog.map(game => game.id)]);
    for(const endpoint of [`/api/host/quizzes/${saved!.id}/duplicate`,'/api/host/quizzes/import']) {
      const response=await page.request.post(endpoint,{
        headers: csrf,
        ...(endpoint.endsWith('import')? { data: { version: 1,quiz: saved!.quiz } }:{})
      });
      expect(response.ok()).toBe(true);
      const copy: SavedQuiz=await response.json();
      copies.push(copy.id);
      expect(copy.quiz.rounds[0].questions).toEqual(saved!.quiz.rounds[0].questions);
    }
    const question=saved!.quiz.rounds[0].questions[1];
    for(const invalid of [{ ...question,miniGame: 'not-a-game' },{ ...question,miniGame: null },
    { ...question,seconds: 181 },{ ...question,answers: ['A','B'] },
    { ...question,miniGame: 'clock',seconds: 5 },{ ...question,unanimityBonus: true }]) {
      const response=await page.request.post('/api/host/quizzes',{
        headers: csrf,data: {
          ...saved!.quiz,rounds: [{ ...saved!.quiz.rounds[0],questions: [invalid] }],
        }
      });
      expect(response.status()).toBe(400);
    }
    await page.getByRole('button',{ name: 'Voorbeeld',exact: true }).click();
    await expect(page.getByRole('region',{ name: 'Quizvoorbeeld' })).toContainText('Broodje bizar');
  } finally {
    for(const id of [...copies,...(saved? [saved.id]:[])])
      expect((await page.request.delete(`/api/host/quizzes/${id}`,{ headers: csrf })).status()).toBe(204);
  }
});

test('ten concurrent players score mini-games atomically without replay or private-board leaks',async ({ page,playwright,baseURL }) => {
  await signIn(page);
  const clients=await Promise.all(Array.from({ length: 10 },() => playwright.request.newContext({ baseURL })));
  const quiz: Quiz={
    title: 'Ten mini-game players',theme: 'party',draft: false,anonymous: true,
    hostVotes: false,doubleFinale: false,jokers: true,teams: ['A','B'],rounds: [
      {
        name: 'Vraag',description: '',multiplier: 1,questions: [
          { text: 'Samen A',mode: 'poll',answers: ['A','B'],excludedNames: [],seconds: 120,doublePoints: false,unanimityBonus: false },
        ]
      },
      {
        name: 'Spel',description: '',multiplier: 2,questions: [
          { text: 'Eend meppen',mode: 'minigame',miniGame: 'mole',answers: [],excludedNames: [],seconds: 120,doublePoints: false,unanimityBonus: false },
        ]
      },
    ]
  };
  const saved: SavedQuiz=await (await page.request.post('/api/host/quizzes',{ headers: csrf,data: quiz })).json();
  const room: RoomAccess=await (await page.request.post(`/api/host/quizzes/${saved.id}/play`,{ headers: csrf })).json();
  const url=`/api/rooms/${room.code}`;
  try {
    const tokens=await Promise.all(clients.map(async (client,index) =>
      (await (await client.post(`${url}/join`,{ data: { name: `Mini${index}` } })).json()).token as string));
    const read=async (token: string): Promise<Game> => (await page.request.get(url,{ headers: headers(token) })).json();
    const command=async (action: string) => expect((await page.request.post(`${url}/control`,{
      headers: headers(room.hostToken),data: { action },
    })).status()).toBe(204);
    expect((await clients[0].get('/api/host/minigames')).status()).toBe(401);
    await command('start'); await command('open');
    const answerId=(await read(tokens[0])).answers[0].id;
    await Promise.all(clients.map(async (client,index) => expect((await client.post(`${url}/vote`,{
      headers: headers(tokens[index]),data: { answerId },
    })).status()).toBe(204)));
    await command('close'); await command('reveal'); await command('leaderboard'); await command('next'); await command('open');
    await Promise.all(clients.map(async (client,index) => {
      const send=() => client.post(`${url}/minigame`,{
        headers: headers(tokens[index]),
        data: { questionNumber: 2,step: 0,action: 'start',joker: index===0 }
      });
      if(index===0) {
        const statuses=await Promise.all([send(),send()].map(async promise => (await promise).status()));
        expect(statuses.sort()).toEqual([204,409]);
      } else expect((await send()).status()).toBe(204);
    }));
    await Promise.all(clients.map(async (client,index) => {
      while(true) {
        const game=await read(tokens[index]);
        expect(game.result).toBeNull();
        expect(game.myPoints).toBe(0);
        expect('points' in game.miniGame!).toBe(false);
        if(game.miniGame!.stage==='done') break;
        expect((await client.post(`${url}/minigame`,{
          headers: headers(tokens[index]),data: {
            questionNumber: 2,step: game.miniGame!.step,action: 'choose',choice: game.miniGame!.tiles!.findIndex(tile => tile>=0),
          }
        })).status()).toBe(204);
      }
    }));
    const tv=await read(room.screenToken);
    expect(tv.voteCount).toBe(10);
    expect(tv.miniGame).toMatchObject({ stage: 'watch',tiles: null,sequence: null,correct: 0 });
    await command('close'); await command('reveal');
    const results=await Promise.all(tokens.map(read));
    results.forEach((game,index) => expect(game.myPoints).toBe(index===0? 12:6));
    expect(results[0].result!.miniGame).toEqual({ participants: 10,completed: 10,points: 66 });
    await command('leaderboard'); await command('finish');
    const final=await read(tokens[0]);
    expect(final.evening).toMatchObject({ points: 76,votes: 10,questions: 2 });
    expect(final.leaderboard!.find(player => player.name==='Mini0')!.score).toBe(13);
    expect(final.teamLeaderboard!.reduce((total,team) => total+team.score,0)).toBe(76);
  } finally {
    await Promise.all(clients.map(client => client.dispose()));
    expect((await page.request.delete(`/api/host/sessions/${room.code}`,{ headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`,{ headers: csrf })).status()).toBe(204);
  }
});
