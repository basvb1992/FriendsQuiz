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

test('the new game pack has English controls, private feedback and an anonymous finale card', async ({ page, browser, baseURL }) => {
  await signIn(page);
  const quiz: Quiz = {
    title: 'English game pack', theme: 'party', draft: false, anonymous: true, hostVotes: false, doubleFinale: false,
    rounds: [{ name: 'Games', description: '', multiplier: 1, questions: ['price', 'blitz'].map(miniGame => ({
      text: miniGame === 'price' ? 'Price sense' : 'Lightning timeline', mode: 'minigame',
      miniGame, seconds: 120, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
    })) }],
  };
  const saved: SavedQuiz = await (await page.request.post('/api/host/quizzes', { headers: csrf, data: quiz })).json();
  const room: RoomAccess = await (await page.request.post(`/api/host/quizzes/${saved.id}/play`, { headers: csrf })).json();
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    await context.addInitScript(() => localStorage.setItem('friendsquiz:language', 'en'));
    const player = await context.newPage();
    const url = `/api/rooms/${room.code}`;
    const { token } = await (await player.request.post(`${url}/join`, { data: { name: 'Alex' } })).json();
    const { token: other } = await (await page.request.post(`${url}/join`, { data: { name: 'Robin' } })).json();
    await player.goto('/?join=1');
    await player.evaluate(({ code, token }) => localStorage.setItem(`friendsquiz:player:${code}`, token), { code: room.code, token });
    await player.goto(`/?room=${room.code}`);
    const read = async (access = token): Promise<Game> => (await page.request.get(url, { headers: headers(access) })).json();
    const control = async (action: string) => expect((await page.request.post(`${url}/control`, {
      headers: headers(room.hostToken), data: { action },
    })).status()).toBe(204);
    await control('start');
    for (const [index, id] of ['price', 'blitz'].entries()) {
      await control('open');
      await player.getByRole('button', { name: 'Start my game', exact: true }).click();
      await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'playing');
      const initial = (await read()).miniGame!;
      await expect(player.locator(id === 'price' ? '.mini-price-item' : '.mini-timeline')).toContainText(initial.clues![0].english);
      if (id === 'price') {
        await player.getByLabel('Your estimate in euros').fill(String(initial.tiles![0] + initial.tiles![1] - initial.tiles![2]));
        await player.getByRole('button', { name: 'Submit estimate', exact: true }).click();
      } else {
        const row = player.locator('.mini-timeline li').nth(1);
        const moved = await row.locator('.mini-weight').innerText();
        await row.getByRole('button', { name: `Move ${moved} up`, exact: true }).click();
        await expect(player.locator('.mini-timeline li').first()).toContainText(moved);
        await player.getByRole('button', { name: 'Submit timeline', exact: true }).click();
      }
      await expect(player.locator('.mini-round')).toHaveAttribute('data-stage', 'done');
      expect((await read()).miniGame).toMatchObject({ target: null, correctOrder: null });
      expect((await page.request.post(`${url}/minigame`, {
        headers: headers(other), data: { questionNumber: index + 1, step: 0, action: 'start' },
      })).status()).toBe(204);
      expect((await page.request.post(`${url}/minigame`, {
        headers: headers(other), data: { questionNumber: index + 1, step: 1, action: 'finish' },
      })).status()).toBe(204);
      await control('close'); await control('reveal');
      await expect(player.getByText(id === 'price' ? 'Fictional price' : 'Correct timeline', { exact: id !== 'price' })).toBeVisible();
      for (const access of [other, room.hostToken, room.screenToken]) {
        const view = (await read(access)).miniGame!;
        if (access === other) expect(view.estimate).toBeNull();
        else expect(view).toMatchObject({ target: null, correctOrder: null });
      }
      expect(await player.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      await control('leaderboard');
      if (index === 0) {
        await control('next');
        expect((await read()).miniGame).toBeNull();
      }
    }
    await control('finish');
    const recap = await read(room.screenToken);
    expect(recap.highlights).toContainEqual({ key: 'groupScore', value: 'Price sense', count: 3, questionNumber: 1 });
    expect(recap.highlights).toContainEqual({ key: 'miniCompleted', value: 'Price sense', count: 2, questionNumber: 1 });
    await player.getByText('Anonymous night card', { exact: true }).click();
    await expect(player.getByLabel('Night card preview')).toContainText('2 players · 2 questions and games played');
    await player.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
    await player.getByRole('button', { name: 'Copy night card', exact: true }).click();
    await expect(player.getByRole('alert')).toContainText('Copying is unavailable.');
  } finally {
    await context.close();
    expect((await page.request.delete(`/api/host/sessions/${room.code}`, { headers: csrf })).status()).toBe(204);
    expect((await page.request.delete(`/api/host/quizzes/${saved.id}`, { headers: csrf })).status()).toBe(204);
  }
});

test('the mini-game catalogue exposes Spanish descriptions', async ({ page }) => {
  await signIn(page);
  const response = await page.request.get('/api/host/minigames');
  expect(response.ok()).toBe(true);
  const catalog: MiniGameDefinition[] = await response.json();
  expect(catalog).toHaveLength(12);
  for (const game of catalog) {
    expect(game.spanishName?.trim()).toBeTruthy();
    expect(game.spanishDescription?.trim()).toBeTruthy();
  }
  expect(catalog.find(game => game.id === 'banana')?.spanishName).toBe('Reflejos de plátano');
});

test('all twelve mini-games are playable on mobile and combine with questions, teams and jokers',async ({ page,browser,baseURL },testInfo) => {
  test.setTimeout(180_000);
  await signIn(page);
  const catalogResponse=await page.request.get('/api/host/minigames');
  expect(catalogResponse.ok()).toBe(true);
  const catalog: MiniGameDefinition[]=await catalogResponse.json();
  expect(catalog).toHaveLength(12);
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
  const contexts=await Promise.all(Array.from({ length: 2 },(_,index) => browser.newContext({
    baseURL,viewport: { width: index === 0 ? 320 : 390,height: index === 0 ? 568 : 844 },isMobile: true,hasTouch: true,
  })));
  const tvContext=await browser.newContext({
    baseURL,viewport: { width: 1920,height: 1080 },reducedMotion: 'reduce',
  });
  try {
    const players=await Promise.all(contexts.map(context => context.newPage()));
    const tvPage=await tvContext.newPage();
    await tvPage.goto(`/?screen=${room.code}#${room.screenToken}`);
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
      await expect(tvPage.locator('.mini-round')).toHaveAttribute('data-game',definition.id);
      await expect(players[0].locator('.mini-hint')).toBeVisible();
      await expect(tvPage.locator('.mini-stage-art')).toBeVisible();
      await expect(tvPage.locator('.mini-grid')).toHaveCount(0);
      expect(await tvPage.locator('.tv-main').evaluate(main => main.scrollHeight <= main.clientHeight + 1),definition.id).toBe(true);
      expect(await players[0].evaluate(() => {
        const header=document.querySelector('.brand')!.getBoundingClientRect();
        const panel=document.querySelector('.mini-round')!.getBoundingClientRect();
        return header.bottom <= panel.top;
      }),definition.id).toBe(true);
      const tiles=players[0].locator('.mini-tile');
      if(await tiles.count()) {
        const bounds=await tiles.evaluateAll(elements => elements.map(element => {
          const box=element.getBoundingClientRect();
          const board=element.closest('.mini-grid')!.getBoundingClientRect();
          return { width: box.width,height: box.height,left: box.left,right: box.right,boardLeft: board.left,boardRight: board.right };
        }));
        for(const box of bounds) {
          expect(box.width,definition.id).toBeGreaterThanOrEqual(44);
          expect(box.height,definition.id).toBeGreaterThanOrEqual(44);
          expect(box.left,definition.id).toBeGreaterThanOrEqual(box.boardLeft - 1);
          expect(box.right,definition.id).toBeLessThanOrEqual(box.boardRight + 1);
        }
      }
      if(definition.id==='sandwich') {
        expect(await tiles.evaluateAll(elements => {
          const firstRow=elements.slice(0,4).map(element => element.getBoundingClientRect());
          return firstRow.slice(1).every((box,index) => box.left-firstRow[index].right >= 4)
            && elements.every(element => {
              const label=element.querySelector('small')!;
              return label.getBoundingClientRect().right <= element.getBoundingClientRect().right;
            });
        })).toBe(true);
      }
      if(process.env.MINIGAME_VISUAL_CAPTURE) {
        await players[0].screenshot({ path: testInfo.outputPath(`${definition.id}-phone.png`),fullPage: true });
        await tvPage.screenshot({ path: testInfo.outputPath(`${definition.id}-tv.png`) });
      }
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
        await expect(players[0].locator('.mini-grid .mini-tile')).toHaveCount(10);
        expect(await players[0].locator('.mini-grid').evaluate(board => {
          const bounds=board.getBoundingClientRect();
          return board.scrollWidth <= board.clientWidth+1 && [...board.querySelectorAll('.mini-tile')].every(tile => {
            const rect=tile.getBoundingClientRect();
            return rect.width >= 44 && rect.height >= 44 && rect.left >= bounds.left && rect.right <= bounds.right;
          });
        })).toBe(true);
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
        expect(await players[0].locator('.mini-directions .button').evaluateAll(buttons =>
          buttons.every(button => button.scrollWidth <= button.clientWidth + 1))).toBe(true);
        const directions=mazeRoute(initial.tiles!);
        for(const direction of directions) {
          const step=(await read(tokens[0])).miniGame!.step;
          await players[0].getByRole('button',{ name: ['↑ Omhoog','→ Rechts','↓ Omlaag','← Links'][direction],exact: true }).click();
          await expect.poll(async () => (await read(tokens[0])).miniGame!.step).toBe(step+1);
        }
      } else if(definition.id==='luggage') {
        const sorted=[...initial.tiles!].sort((a,b) => a-b);
        for(const [position,weight] of sorted.entries()) {
          const expected = players[0].locator('.mini-luggage li').nth(position)
            .getByRole('button',{ name: `Koffer ${weight} omhoog`,exact: true });
          for(let moves=0; moves<initial.tiles!.length && await expected.count()===0; moves++)
            await players[0].getByRole('button',{ name: `Koffer ${weight} omhoog`,exact: true }).click();
          await expect(expected).toHaveCount(1);
        }
        await players[0].getByRole('button',{ name: 'Koffers insturen',exact: true }).click();
      } else if(definition.id==='sandwich') {
        for(const value of initial.sequence!) await choose(value);
      } else if(definition.id==='price'||definition.id==='blitz') {
        await command('pause');
        await players[0].reload();
        await expect(players[0].getByText('De quizmaster heeft gepauzeerd.',{ exact: false })).toBeVisible();
        const paused = await read(tokens[0]);
        expect((await players[0].request.post(`${url}/minigame`, {
          headers: headers(tokens[0]), data: { questionNumber: index+1,step: paused.miniGame!.step,
            action: definition.id==='price' ? 'estimate' : 'order',choice: definition.id==='price' ? 1 : undefined,
            order: definition.id==='blitz' ? [0,1,2] : undefined },
        })).status()).toBe(409);
        await command('resume');
        await expect(players[0].locator('.mini-round')).toHaveAttribute('data-stage', 'playing');
        if(definition.id==='price') {
          const target = initial.tiles![0]+initial.tiles![1]-initial.tiles![2];
          await players[0].getByLabel('Jouw schatting in euro’s').fill(String(target));
          await players[0].getByRole('button',{ name: 'Prijs insturen',exact: true }).click();
        } else {
          const years: Record<string, number> = {
            'Eerste bemande maanlanding':1969,'Eerste moderne Olympische Spelen':1896,
            'Eerste iPhone verschijnt':2007,'Berlijnse Muur valt':1989,
            'Eerste publieke spoorlijn met stoomtreinen':1825,'Eerste aangedreven vlucht van de Wrights':1903,
            'Eerste mens in de ruimte':1961,'Eerste Harry Potter-boek verschijnt':1997,
          };
          const sorted = [...initial.clues!].sort((a,b) => years[a.dutch]-years[b.dutch]);
          for(const [position, clue] of sorted.entries()) {
            const expected = players[0].locator('.mini-timeline li').nth(position).getByRole('button',{ name: `${clue.dutch} omhoog`,exact: true });
            for(let moves=0;moves<3 && await expected.count()===0;moves++)
              await players[0].getByRole('button',{ name: `${clue.dutch} omhoog`,exact: true }).click({ timeout: 5_000 });
            await expect(expected).toHaveCount(1);
          }
          await players[0].getByRole('button',{ name: 'Tijdlijn insturen',exact: true }).click({ timeout: 5_000 });
        }
      }
      await expect.poll(async () => (await read(tokens[0])).miniGame!.stage).toBe('done');
      if(definition.id==='price'||definition.id==='blitz') {
        expect((await read(tokens[0])).miniGame!.target).toBeNull();
        expect((await read(tokens[0])).miniGame!.correctOrder).toBeNull();
        await players[0].reload();
        await expect(players[0].getByText('Klaar! Je poging is opgeslagen.',{ exact: false })).toBeVisible();
      }
      expect((await page.request.post(`${url}/minigame`,{
        headers: headers(tokens[0]),data: { questionNumber: index+1,step: 1,action: 'finish' },
      })).status()).toBe(409);
      expect(await players[0].evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      expect((await read(room.hostToken)).voteCount).toBe(2);
      await command('close'); await command('reveal');
      const game=await read(tokens[0]);
      const points=index===0? 12:6;
      expect(game.myPoints,definition.id).toBe(points);
      total+=points;
      expect(game.result!.leaderboard.find(row => row.name==='Anna')!.score).toBe(total);
      expect(game.result!.leaderboard.find(row => row.name==='Bram')!.score).toBe(0);
      expect(game.result!.miniGame).toEqual({ participants: 2,completed: 2,points });
      if(definition.id==='price') {
        expect(game.miniGame!.target).toBe(initial.tiles![0]+initial.tiles![1]-initial.tiles![2]);
        expect((await read(room.screenToken)).miniGame!.target).toBeNull();
        await expect(players[0].getByText('Fictieve prijs',{ exact:false })).toBeVisible();
      }
      if(definition.id==='blitz') {
        expect(game.miniGame!.correctOrder).toHaveLength(3);
        expect((await read(room.screenToken)).miniGame!.correctOrder).toBeNull();
        await expect(players[0].getByText('Juiste tijdlijn',{ exact:true })).toBeVisible();
      }
      expect((await page.request.post(`${url}/control`,{ headers: headers(room.hostToken),data: { action: 'reveal' } })).status()).toBe(409);
      await command('leaderboard'); await command('next');
    }
    await command('open');
    const trivia=await read(tokens[0]);
    expect((await players[0].request.post(`${url}/vote`,{ headers: headers(tokens[0]),data: { answerId: trivia.answers[0].id } })).status()).toBe(204);
    await command('close'); await command('reveal'); await command('leaderboard'); await command('finish');
    const final=await read(tokens[0]);
    expect(total).toBe(78);
    expect(final.leaderboard!.find(row => row.name==='Anna')!.score).toBe(82);
    expect(final.teamLeaderboard!.find(row => row.name==='A')!.score).toBe(82);
    expect(final.evening).toMatchObject({ questions: 13,votes: 1,points: 82,jokers: 1 });
    expect(final.answerHistory!.filter(question => question.miniGame)).toHaveLength(12);
    await players[0].reload();
    await players[0].getByText('Alle antwoorden terugkijken',{ exact: true }).click();
    await players[0].getByText('1. Banaanreflex',{ exact: true }).click();
    await expect(players[0].getByText('1. Banaanreflex',{ exact: true }).locator('..')).toContainText('12 punten verdiend');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await tvContext.close();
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

test('game instructions remain readable and card controls fit across all quiz themes',async ({ page,browser,baseURL }) => {
  test.setTimeout(120_000);
  await signIn(page);
  for(const theme of ['party','neon','classic','contrast','lounge'] as const) {
    const quiz: Quiz={ title: `Mini visual ${theme}`,theme,draft: false,anonymous: true,hostVotes: false,doubleFinale: false,
      rounds: [{ name: 'Spelen',description: '',multiplier: 1,questions: [{
        text: 'Sokkenchaos',mode: 'minigame',miniGame: 'socks',seconds: 120,doublePoints: false,
        unanimityBonus: false,answers: [],excludedNames: [],
      }] }] };
    const savedResponse=await page.request.post('/api/host/quizzes',{ headers: csrf,data: quiz });
    expect(savedResponse.status()).toBe(200);
    const saved: SavedQuiz=await savedResponse.json();
    const room: RoomAccess=await (await page.request.post(`/api/host/quizzes/${saved.id}/play`,{ headers: csrf })).json();
    const en=theme==='contrast';
    const context=await browser.newContext({ baseURL,viewport: { width: 320,height: 568 },isMobile: true,hasTouch: true,reducedMotion: 'reduce' });
    try {
      const player=await context.newPage();
      const join=async (name: string) => {
        const response=await player.request.post(`/api/rooms/${room.code}/join`,{ data: { name } });
        expect(response.status()).toBe(200);
        return response.json();
      };
      const { token }=await join('Robin');
      await join('Sam');
      const control=async (action: string) => expect((await page.request.post(`/api/rooms/${room.code}/control`,{
        headers: headers(room.hostToken),data: { action },
      })).status()).toBe(204);
      await control('start'); await control('open');
      await player.goto('/?join=1');
      await player.evaluate(({ code,token,en }) => {
        localStorage.setItem(`friendsquiz:player:${code}`,token);
        if(en) localStorage.setItem('friendsquiz:language','en');
      },{ code: room.code,token,en });
      await player.goto(`/?room=${room.code}`);
      await player.getByRole('button',{ name: en ? 'Start my game' : 'Start mijn spel',exact: true }).click();
      const hint=player.locator('.mini-hint');
      await expect(hint).toHaveText(en ? 'Turn over two cards and find the pairs.' : 'Draai twee kaartjes om en vind de paren.');
      const ratio=await hint.evaluate(element => {
        const canvas=document.createElement('canvas');
        canvas.width=1; canvas.height=1;
        const context=canvas.getContext('2d')!;
        const rgb=(color: string) => {
          context.clearRect(0,0,1,1); context.fillStyle=color; context.fillRect(0,0,1,1);
          return [...context.getImageData(0,0,1,1).data].slice(0,3).map(value => {
            const v=value/255;
            return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
          }).reduce((sum,value,index) => sum+value*[.2126,.7152,.0722][index],0);
        };
        const style=getComputedStyle(element), a=rgb(style.color), b=rgb(style.backgroundColor);
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      });
      expect(ratio,theme).toBeGreaterThanOrEqual(4.5);
      const board=player.locator('.mini-grid');
      await expect(board.locator('.mini-tile')).toHaveCount(12);
      expect(await board.evaluate(element => element.scrollWidth <= element.clientWidth+1),theme).toBe(true);
      expect(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth),theme).toBe(true);
      const first=board.locator('.mini-tile').first();
      await expect(first).toHaveAttribute('aria-label',en ? 'Card 1' : 'Kaart 1');
      await first.focus();
      await expect(first).toBeFocused();
      await first.press('Enter');
      await expect(first).toHaveAttribute('aria-label',en ? /^Card 1: / : /^Kaart 1: /);
    } finally {
      await context.close();
      expect((await page.request.delete(`/api/host/sessions/${room.code}`,{ headers: csrf })).status()).toBe(204);
      expect((await page.request.delete(`/api/host/quizzes/${saved.id}`,{ headers: csrf })).status()).toBe(204);
    }
  }
});

test('hosts insert and reorder all twelve games, and stored templates preserve placement',async ({ page }) => {
  await signIn(page);
  await page.goto('/?host=dashboard');
  await page.getByRole('button',{ name: 'Nieuwe quiz',exact: true }).click();
  await page.getByLabel('Quiztitel',{ exact: true }).fill('Mini-game authoring');
  await page.getByLabel('Rondenaam',{ exact: true }).fill('Onze ronde');
  await page.getByLabel('Vraag 1',{ exact: true }).fill('Wie kent ons?');
  const catalog: MiniGameDefinition[]=await (await page.request.get('/api/host/minigames')).json();
  await page.getByText('Minigame toevoegen · 12',{ exact: true }).click();
  for(const [index,game] of catalog.entries()) {
    await page.getByRole('combobox', { name: 'Spel uit de bibliotheek', exact: true }).selectOption(game.id);
    await page.getByRole('combobox', { name: 'Invoegen op positie', exact: true }).selectOption(index===0? '0':'end');
    await page.getByRole('button',{ name: 'Voeg dit spel toe',exact: true }).click();
  }
  await page.getByRole('button',{ name: 'Vraag omlaag 1',exact: true }).click();
  await expect(page.getByLabel('Vraag 1',{ exact: true })).toHaveValue('Wie kent ons?');
  await expect(page.getByLabel('Vraag 2',{ exact: true })).toHaveValue('Banaanreflex');
  await expect(page.getByRole('combobox', { name: 'Minigame kiezen', exact: true })).toHaveCount(12);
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
