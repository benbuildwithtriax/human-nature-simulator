/**
 * Browser tests of the journeys that matter, against the production build.
 *
 *   npm run build && npm run e2e
 *
 * Needs a local Chrome or Edge; set CHROME_PATH if it is somewhere unusual.
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const PORT = 4179;
const URL = `http://localhost:${PORT}/`;
const KEY = 'human-nature-simulator.world';
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));
if (!chrome) {
  console.error('No Chrome found. Set CHROME_PATH.');
  process.exit(2);
}
if (!fs.existsSync('dist/index.html')) {
  console.error('No build found. Run: npm run build');
  process.exit(2);
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { shell: true, stdio: 'ignore' });
const stopServer = () => {
  try {
    if (process.platform === 'win32') execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
    else server.kill();
  } catch {
    /* already gone */
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(URL)).ok) break;
  } catch {
    await sleep(250);
  }
}

const results = [];
const ok = (name, cond, extra = '') => {
  results.push({ name, pass: !!cond });
  console.log(`  ${cond ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};
let browser;
try {
  browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--window-size=1500,950', '--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 950 });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  const text = () => page.evaluate(() => document.body.innerText);
  // The society is saved to IndexedDB, a moment after each change.
  const saved = async () => {
    await sleep(350);
    return page.evaluate(
      () =>
        new Promise((resolve) => {
          const open = indexedDB.open('human-nature-simulator', 1);
          open.onupgradeneeded = () => open.result.createObjectStore('society');
          open.onerror = () => resolve(null);
          open.onsuccess = () => {
            const get = open.result.transaction('society', 'readonly').objectStore('society').get('current');
            get.onsuccess = () => {
              open.result.close();
              resolve(typeof get.result === 'string' ? get.result : null);
            };
            get.onerror = () => resolve(null);
          };
        }),
    );
  };
  const world = async () => JSON.parse((await saved()) || 'null');
  const day = async () => Number(await page.evaluate(() => document.querySelector('header .num.text-2xl')?.textContent ?? -1));
  const click = async (label, sel = 'button', scope = 'body') => {
    const done = await page.evaluate(
      (label, sel, scope) => {
        const el = [...document.querySelectorAll(`${scope} ${sel}`)].find((b) => b.innerText.trim().toLowerCase().startsWith(label.toLowerCase()));
        if (el) el.click();
        return !!el;
      },
      label,
      sel,
      scope,
    );
    if (!done) ok(`find ${sel} "${label}"`, false);
    await sleep(140);
    return done;
  };
  const go = async (hash) => {
    await page.goto(URL + hash);
    await sleep(350);
  };
  const subject = async (id) => {
    await go('#/god');
    await page.evaluate((id) => {
      const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === id));
      s?.setAttribute('data-e2e', 'subject');
    }, id);
    await page.select('[data-e2e=subject]', id);
    await sleep(200);
  };
  const removeVia = async (id, mode, label) => {
    await subject(id);
    await page.click(`[data-removal=${mode}]`);
    await sleep(120);
    await click(`Confirm — ${label}`);
    await sleep(250);
  };
  const openDossier = async (name) => {
    await go('#/individuals');
    await page.evaluate((name) => [...document.querySelectorAll('main button')].find((b) => b.innerText.includes(name))?.click(), name);
    await sleep(300);
  };

  console.log('\nFirst visit');
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        localStorage.clear();
        const del = indexedDB.deleteDatabase('human-nature-simulator');
        del.onsuccess = del.onerror = del.onblocked = () => resolve(null);
      }),
  );
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(400);
  ok('a welcome appears on the first visit', !!(await page.$('[data-testid=welcome]')));
  await click('Begin observing');
  ok('…and goes away when dismissed', !(await page.$('[data-testid=welcome]')));
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  ok('…and does not return', !(await page.$('[data-testid=welcome]')));
  ok('the society starts on day 0', (await day()) === 0);

  console.log('\nRunning the simulation');
  await click('+30');
  await click('+30');
  ok('time advances', (await day()) === 60, `day ${await day()}`);
  let w = await world();
  ok('the society is saved as it runs', w?.day === 60 && w.version === 6);
  ok('memories, private drives and decision traces are being recorded', w.roster.some((id) => w.people[id].memories.length > 0) && w.roster.every((id) => w.people[id].inner) && w.roster.some((id) => w.people[id].recent.length > 0));

  console.log('\nDossier: mind and decision inspector');
  const someone = w.roster.map((id) => w.people[id]).filter((p) => p.alive && p.memories.length > 1 && p.decisions.some((d) => d.trace))[0] ?? w.people[w.roster[0]];
  await openDossier(someone.name);
  ok('a dossier opens', (await text()).includes(someone.name) && !!(await page.$('[role=dialog]')));
  await click('Mind', '[role=tab]');
  ok('the Mind tab shows what they remember', (await page.$$('[data-testid=memory]')).length > 0 && /private motivations/i.test(await text()));
  await click('Life', '[role=tab]');
  await click('Why?', 'button', '[role=dialog]');
  const insp = await page.$eval('[data-testid=decision-inspector]', (e) => e.innerText).catch(() => '');
  ok('a decision can be opened to show how it was reached', /Drawn toward it by|Held back by/i.test(insp) && /likely/.test(insp), insp.split('\n')[0]);
  ok('…with the alternatives and the outcome', /Also considered/i.test(insp) && /What followed/i.test(insp));
  await page.keyboard.press('Escape');

  console.log('\nRemoval: a death in a marriage');
  // Bring two people together with the existing God Mode tools, so the test does not depend on luck.
  w = await world();
  let couple = w.roster.map((id) => w.people[id]).find((p) => p.alive && p.married && p.partnerId && w.people[p.partnerId].alive);
  if (!couple) {
    for (let i = 0; i < 4 && !couple; i++) {
      await go('#/society');
      await click('+30');
      w = await world();
      couple = w.roster.map((id) => w.people[id]).find((p) => p.alive && p.married && p.partnerId && w.people[p.partnerId].alive);
    }
  }
  ok('a married couple exists to test with', !!couple, couple ? `${couple.name} and ${w.people[couple.partnerId].name}, day ${w.day}` : 'none after 180 days');
  if (couple) {
    const spouse = w.people[couple.partnerId];
    const rel = w.rels[couple.id < spouse.id ? `${couple.id}|${spouse.id}` : `${spouse.id}|${couple.id}`];
    await subject(couple.id);
    ok('God Mode offers four distinct kinds of removal', (await page.$$('[data-removal]')).length === 4);
    await removeVia(couple.id, 'death', 'death');
    w = await world();
    const s = w.people[spouse.id];
    const g = s.griefs.find((x) => x.about === couple.id);
    ok('the person is recorded as dead', !w.people[couple.id].alive && w.people[couple.id].departedWhy === 'died');
    ok('the surviving spouse reacts according to the bond they had', !!g && (rel.affinity > 20 ? !g.relief && g.intensity > 25 : true), g ? `${g.role}; affinity was ${Math.round(rel.affinity)}; ${g.relief ? 'relief' : `grief ${Math.round(g.intensity)}`}` : 'no reaction recorded');
    ok('…and it is written into their own history', s.timeline.some((t) => t.day === w.day && t.text.includes(couple.name)));
    ok('…and they are no longer listed as married to the dead', s.partnerId === null && s.widowedDay === w.day);
    await openDossier(spouse.name);
    const dz = await page.$eval('[role=dialog]', (e) => e.innerText);
    ok('the dossier shows them as widowed', /Widowed day/.test(dz), g && !g.relief && g.intensity >= 25 ? (/In mourning/.test(dz) ? 'and in mourning' : 'mourning chip missing') : '');
    await click('Mind', '[role=tab]');
    ok('…and the loss appears under Mind', /losses/i.test(await page.$eval('[role=dialog]', (e) => e.innerText)));
    await page.keyboard.press('Escape');
    await go('#/society');
    await click('+30');
    w = await world();
    const g2 = w.people[spouse.id].griefs.find((x) => x.about === couple.id);
    ok('thirty days on, the loss has not simply evaporated', !!g2 && (g2.relief || g2.stage === 2 || g2.intensity > 5), g2 ? `stage ${g2.stage}, weight ${Math.round(g2.intensity)} of ${Math.round(g2.peak)}` : '');
  }

  console.log('\nRemoval: disappearance and complete erasure');
  w = await world();
  const living = () => w.roster.map((id) => w.people[id]).filter((p) => p.alive && !p.office);
  const friends = (p) => Object.values(w.rels).filter((r) => (r.a === p.id || r.b === p.id) && r.affinity >= 40).length;
  const liked = living().sort((a, b) => friends(b) - friends(a))[0];
  await removeVia(liked.id, 'disappearance', 'disappearance');
  w = await world();
  const hoping = w.roster.map((id) => w.people[id]).filter((p) => p.griefs.some((g) => g.about === liked.id && g.hope > 25));
  ok('a disappearance leaves people hoping, not mourning', w.people[liked.id].departedWhy === 'vanished' && hoping.length > 0, `${hoping.length} still expect ${liked.first} back`);
  const victim = living().find((p) => p.id !== liked.id && friends(p) > 0);
  await removeVia(victim.id, 'obliterate', 'complete erasure');
  const raw = await saved();
  w = JSON.parse(raw);
  ok('complete erasure leaves no trace anywhere in the saved society', !raw.includes(victim.name) && !w.people[victim.id] && !Object.keys(w.rels).some((k) => k.split('|').includes(victim.id)));
  ok('…and nobody grieves', !w.roster.some((id) => w.people[id].griefs.some((g) => g.about === victim.id)));

  console.log('\nStories, causes and families');
  await go('#/society');
  await click('+30');
  await click('+30');
  w = await world();
  ok('families exist, and the record keeps who is kin to whom', w.roster.some((id) => w.people[id].kin.length > 0) && Object.values(w.rels).some((r) => r.kin));
  ok('the front page opens with a reading of the town', ((await page.$eval('[data-testid=lede]', (e) => e.innerText).catch(() => '')) || '').length > 60);
  ok('…and shows the stories unfolding and who to watch', (await page.$$('[data-testid=front-stories] article')).length > 0 && (await page.$$('[data-testid=watchlist] li')).length > 0);
  await go('#/stories');
  const cards = await page.$$('[data-testid=story]');
  ok('the Stories section lists the open threads', cards.length > 0 && cards.length === Math.min(15, w.stories.filter((s) => s.open).length), `${cards.length} shown · ${w.stories.filter((s) => s.open).length} open · ${w.stories.length} in all`);
  const beatsOk = w.stories.every((s) => s.beats.every((b) => b.event < w.nextId && b.day <= w.day));
  ok('…each made only of events on record', beatsOk);
  const caused = w.events.filter((e) => e.cause !== undefined);
  ok('events record what they followed from', caused.length > 0 && caused.every((e) => e.cause < e.id), `${caused.length} of ${w.events.length}`);
  await go('#/archive');
  const chains = await page.$$('[data-testid=chain] button');
  ok('the archive shows the chain behind an event', chains.length > 0, `${chains.length} entries carry one`);
  if (chains.length) {
    await chains[0].click();
    await sleep(150);
    ok('…which opens to show what came before and after', (await page.$$('[data-testid=chain] ol li')).length >= 2);
  }
  const withKin = w.roster.map((id) => w.people[id]).find((p) => p.alive && p.kin.length > 0);
  await openDossier(withKin.name);
  await click('Profile', '[role=tab]');
  ok('a dossier shows the family', !!(await page.$('[role=dialog] [data-testid=family]')));
  await click('Relationships', '[role=tab]');
  await click('History', 'button', '[role=dialog]');
  ok('…and the history of a bond can be opened', !!(await page.$('[role=dialog] [data-testid=bond]')));
  await page.keyboard.press('Escape');

  console.log('\nWhat an intervention changed');
  await go('#/god');
  await click('Recession');
  ok('an act is followed by an account of what it changed', !!(await page.$('[data-testid=aftermath]')));
  await click('+30', 'button', 'header');
  await click('What would have happened otherwise');
  await page.waitForSelector('[data-testid=otherwise]', { timeout: 30000 }).catch(() => {});
  const other = await page.$eval('[data-testid=otherwise]', (e) => e.innerText).catch(() => '');
  ok('…and the untouched town can be replayed for comparison', /30 days after the act/.test(other) && /one alternate history/.test(other));
  const feverCount = async () => (await world()).events.filter((e) => e.kind === 'epidemic').length;
  const feverBefore = await feverCount();
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith('Fever'))?.click());
  await sleep(150);
  ok('a crisis is not unleashed by a single press', (await feverCount()) === feverBefore && /Press again to confirm/.test(await text()));

  console.log('\nTheme');
  await page.evaluate(() => document.querySelector('header button[aria-label*="paper theme"]')?.click());
  await sleep(150);
  ok('the paper theme can be switched on', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'paper');
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  ok('…and is remembered', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'paper');
  await page.evaluate(() => document.querySelector('header button[aria-label*="night theme"]')?.click());

  console.log('\nChronicle');
  await go('#/archive');
  await click('Chronicle', '[role=tab]');
  ok('the Chronicle lists the turning points', !!(await page.$('[data-testid=chronicle]')) && (await page.$$('[data-testid=chronicle] li')).length > 0, `${(await page.$$('[data-testid=chronicle] li')).length} entries`);

  console.log('\nSave and restore');
  const before = await world();
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  ok('reloading restores the same day', (await day()) === before.day);
  await click('+1');
  w = await world();
  ok('…with griefs and memories intact', w.day === before.day + 1 && w.roster.some((id) => w.people[id].griefs.length > 0) && w.roster.some((id) => w.people[id].memories.length > 2));
  // An older save, as earlier versions left it: in localStorage, without anything this version
  // added, and marked as version 4.
  const current = await saved();
  await page.evaluate((k, current) => {
    const o = JSON.parse(current);
    for (const id of o.roster) for (const f of ['memories', 'inner', 'griefs', 'recent', 'widowedDay', 'kin', 'form', 'burden', 'warnedDay']) delete o.people[id][f];
    for (const f of ['news', 'circles', 'chronicle', 'marks', 'minors', 'stories']) delete o[f];
    for (const k in o.rels) for (const f of ['kin', 'elder', 'strain', 'strainWhy', 'lastQuarrelDay', 'affair', 'log']) delete o.rels[k][f];
    for (const e of o.events) delete e.cause;
    delete o.politics.graft;
    for (const id of o.roster) if (['vanished', 'erased'].includes(o.people[id].departedWhy)) o.people[id].departedWhy = 'removed';
    o.version = 4;
    // Stop the page saving over it on the way out.
    window.addEventListener('beforeunload', (e) => e.stopImmediatePropagation(), true);
    localStorage.setItem(k, JSON.stringify(o));
    Storage.prototype.setItem = () => {};
    IDBObjectStore.prototype.put = () => {
      throw new Error('saving is off for this step');
    };
    return new Promise((resolve) => {
      const open = indexedDB.open('human-nature-simulator', 1);
      open.onsuccess = () => {
        const t = open.result.transaction('society', 'readwrite');
        t.objectStore('society').delete('current');
        t.oncomplete = () => {
          open.result.close();
          resolve(null);
        };
      };
    });
  }, KEY, current);
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  ok('a save from an earlier version, kept in localStorage, opens on the same day', (await day()) === w.day, `day ${await day()}`);
  await click('+7');
  const up = await world();
  ok('…is upgraded, and runs on', up?.version === 6 && Array.isArray(up.stories) && Array.isArray(up.minors) && up.roster.every((id) => Array.isArray(up.people[id].kin) && typeof up.people[id].form === 'number') && up.day === w.day + 7 && up.roster.every((id) => up.people[id].inner && Array.isArray(up.people[id].memories)));

  console.log('\nLaboratory');
  await go('#/lab');
  const dayBefore = await day();
  const fpBefore = (await saved())?.length;
  await click('Boom or bust');
  await click('30 days');
  const runOnce = async () => {
    await click('Run the experiment');
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Run the experiment' && !b.disabled) && document.querySelector('[data-testid=lab-results]'), { timeout: 120000 });
    await sleep(200);
    return page.$$eval('[data-testid=lab-results] tbody tr:last-child td', (tds) => tds.slice(1).map((t) => t.innerText.trim()));
  };
  const fp1 = await runOnce();
  ok('an experiment runs three societies side by side', fp1.length === 3 && fp1.every((x) => /^[0-9a-f]{8}$/.test(x)), fp1.join(' '));
  ok('different interventions give different societies', new Set(fp1).size === 3);
  const labText = await page.$eval('[data-testid=lab-results]', (e) => e.innerText);
  ok('…identical until the day of the intervention', /identical to it until day 1[01]/.test(labText), (labText.match(/was identical to it until day \d+/) ?? [''])[0]);
  ok('a comparison chart is drawn', !!(await page.$('[data-testid=lab-results] svg')));
  const fp2 = await runOnce();
  ok('running the same design again reproduces it exactly', fp1.join() === fp2.join(), fp2.join(' '));
  ok('the society being watched is untouched', (await day()) === dayBefore && (await saved())?.length === fpBefore);

  console.log('\nLaboratory — replication');
  const runMany = async () => {
    await click('Run the experiment');
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Run the experiment' && !b.disabled) && document.querySelector('[data-testid=lab-replicated]'), { timeout: 300000 });
    await sleep(200);
    return page.$eval('[data-testid=lab-replicated] table', (t) => t.innerText);
  };
  await click('5 times');
  const rep1 = await runMany();
  ok('the same comparison runs five times over', /5 runs of each/i.test(await page.$eval('[data-testid=lab-replicated]', (e) => e.innerText)) && /±/.test(rep1));
  ok('each difference is reported with how often it held', /(higher|lower) in \d\/5/.test(rep1), (rep1.match(/[^\n]*(?:higher|lower) in \d\/5/) ?? [''])[0].trim());
  const dots = await page.$$eval('[data-testid=lab-replicated] svg circle[stroke]', (c) => c.length);
  ok('every run is drawn, one dot each', dots === 15, `${dots} dots for 3 societies × 5 runs`);
  const rep2 = await runMany();
  ok('a replicated design reproduces exactly', rep1 === rep2);
  await click('Once');
  await click('Single run');
  await sleep(150);
  ok('the single run is still there to return to', !!(await page.$('[data-testid=lab-results]')));
  ok('the society being watched is still untouched', (await day()) === dayBefore && (await saved())?.length === fpBefore);

  console.log('\nSmaller screens');
  for (const [wd, ht, label] of [
    [390, 800, 'phone'],
    [820, 1100, 'tablet'],
  ]) {
    await page.setViewport({ width: wd, height: ht });
    let overflow = [];
    for (const v of ['society', 'stories', 'individuals', 'relationships', 'observatory', 'archive', 'god', 'lab', 'guide']) {
      await go(`#/${v}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 2) overflow.push(`${v} +${over}px`);
    }
    ok(`${label} (${wd}px): no page scrolls sideways`, !overflow.length, overflow.join(', '));
    const nav = await page.$$eval('nav li button', (b) => b.filter((x) => x.offsetParent !== null).length);
    ok(`${label}: all eight sections are reachable`, nav === 8, `${nav} buttons`);
  }
  await page.setViewport({ width: 390, height: 800 });
  w = await world();
  const anyone = w.roster.map((id) => w.people[id]).find((p) => p.alive);
  await openDossier(anyone.name);
  await click('Mind', '[role=tab]');
  const fits = await page.evaluate(() => {
    const d = document.querySelector('[role=dialog]');
    return d ? d.getBoundingClientRect().width <= window.innerWidth + 1 && d.scrollWidth <= d.clientWidth + 2 : false;
  });
  ok('phone: the dossier and its Mind tab fit the screen', fits);

  ok('no errors were logged by the page', !errors.length, errors.slice(0, 3).join(' | '));
} catch (e) {
  ok('the test run completed', false, String(e?.message ?? e));
} finally {
  await browser?.close();
  stopServer();
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed.`);
process.exit(failed.length ? 1 : 0);
