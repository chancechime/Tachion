/**
 * Records the README loops and portfolio videos from the real extension, with the tests' stand-in
 * Notion and a made-up posting. Needs ffmpeg.
 *
 *   npm run video                         everything
 *   npm run video -- save wide light      one scene, shape and theme (any of them, any order)
 *
 * The page runs at a third of the speed (animations, timers, cursor) while sharp frames are captured,
 * and ffmpeg speeds the result up again: smooth 60 fps without a fast computer.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type CDPSession, type Frame, type Page } from '@playwright/test';
import { BRAND, markOnBlueSvg } from '../../lib/brand.ts';
import { startMockNotion, type MockNotion } from '../../tests/e2e/mock-notion.ts';
import { SCENES, type Scene } from './scenes.ts';

const ROOT = join(import.meta.dirname, '../..');
const PORT = 4330;
const HOST = 'http://jobs.wingtip.example';
const SLOW = 3;
const FPS = 60;

/** Output size, where things go, and how large the drawn page is (`scale`). */
export const SHAPES = {
  wide: {
    size: [1920, 1080],
    window: [720, 60, 1120, 960],
    scale: 1.32,
    caption: [90, 380, 540, 68],
    logo: [90, 80],
  },
  square: {
    size: [1080, 1080],
    window: [50, 250, 980, 780],
    scale: 1.05,
    caption: [50, 110, 980, 52],
    logo: [50, 40],
  },
  vertical: {
    size: [1080, 1920],
    window: [50, 420, 980, 1440],
    scale: 2,
    caption: [60, 190, 960, 76],
    logo: [60, 90],
  },
} as const;
export type Shape = keyof typeof SHAPES;
export type Theme = 'light' | 'dark';

/** What a scene can do. Times are in video milliseconds. */
export class Stage {
  private at: [number, number] = [0, 0];
  readonly page: Page;
  readonly mock: MockNotion;
  readonly shape: Shape;
  /** When the still was asked for (see `still`). */
  stillAt = 0;
  constructor(page: Page, mock: MockNotion, shape: Shape) {
    this.page = page;
    this.mock = mock;
    this.shape = shape;
  }

  wait(ms: number) {
    return new Promise((r) => setTimeout(r, ms * SLOW));
  }

  /** A spot in the drawn window, as shares of its width and height. */
  point(x: number, y: number): [number, number] {
    const [l, t, w, h] = SHAPES[this.shape].window;
    return [l + w * x, t + h * y];
  }

  async caption(title: string, detail = '') {
    await this.page.evaluate(
      ([title, detail]) => {
        const el = document.querySelector<HTMLElement>('#caption')!;
        const show = () => {
          el.textContent = title!;
          if (detail)
            el.append(Object.assign(document.createElement('small'), { textContent: detail }));
          el.animate(
            [
              { opacity: 0, transform: 'translateY(18px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
          );
        };
        if (!el.textContent) return show();
        el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = show;
      },
      [title, detail],
    );
  }

  /** The Tachion form inside the page's panel. */
  async form(): Promise<Frame> {
    for (let i = 0; i < 200; i++) {
      const f = this.page.frames().find((f) => f.url().includes('/form.html'));
      if (f) return f;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('The Tachion panel did not open.');
  }

  /** Where an element is on screen, also inside the zoomed panel (Playwright ignores the zoom). */
  async box(selector: string, frame?: Frame) {
    const target = (frame ?? this.page).locator(selector).first();
    await target.waitFor({ state: 'visible', timeout: 15_000 });
    const r = await target.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    });
    if (!frame) return r;
    const host = await (
      await frame.frameElement()
    ).evaluate((node) => {
      const el = node as HTMLElement;
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, scale: b.width / el.offsetWidth };
    });
    const k = host.scale;
    return { x: host.x + r.x * k, y: host.y + r.y * k, w: r.w * k, h: r.h * k };
  }

  async moveTo(selector: string, frame?: Frame, at: [number, number] = [0.5, 0.5], ms = 650) {
    const b = await this.box(selector, frame);
    await this.moveXY(b.x + b.w * at[0], b.y + b.h * at[1], ms);
  }

  async moveXY(x: number, y: number, ms = 650) {
    await this.page.evaluate(
      ([x0, y0, x1, y1, ms]) => {
        const el = document.querySelector('#cursor')!;
        el.animate(
          [
            { transform: `translate(${x0}px,${y0}px)` },
            { transform: `translate(${x1}px,${y1}px)` },
          ],
          { duration: ms, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'forwards' },
        );
      },
      [...this.at, x, y, ms] as number[],
    );
    await this.wait(ms);
    this.at = [x, y];
    await this.page.mouse.move(x, y);
  }

  async click(selector: string, frame?: Frame, at?: [number, number]) {
    await this.moveTo(selector, frame, at);
    const [l, t, w, h] = SHAPES[this.shape].window;
    const [x, y] = this.at;
    if (x < l || y < t || x > l + w || y > t + h)
      throw new Error(`${selector} is outside the drawn window. Zoom out or scroll to it first.`);
    await this.wait(90);
    await this.page.evaluate(([x, y]) => {
      const p = `translate(${x}px,${y}px)`;
      document.querySelector('#ring')!.animate(
        [
          { transform: `${p} scale(.2)`, opacity: 0.45 },
          { transform: `${p} scale(1)`, opacity: 0 },
        ],
        { duration: 420, easing: 'ease-out' },
      );
    }, this.at);
    await this.page.mouse.click(...this.at);
  }

  /** Scrolls the form smoothly until the element is in the middle. */
  async scroll(selector: string, frame: Frame, ms = 900) {
    await frame
      .locator(selector)
      .first()
      .evaluate((el, ms) => {
        let box = el.parentElement!;
        while (
          box.scrollHeight <= box.clientHeight + 1 ||
          getComputedStyle(box).overflowY === 'visible'
        ) {
          if (!box.parentElement) break;
          box = box.parentElement;
        }
        const e = el.getBoundingClientRect();
        const b =
          box === document.documentElement
            ? { top: 0, height: innerHeight }
            : box.getBoundingClientRect();
        const from = box.scrollTop;
        const by = e.top + e.height / 2 - (b.top + b.height / 2);
        const start = performance.now();
        const step = () => {
          const t = Math.min(1, (performance.now() - start) / ms);
          const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
          box.scrollTop = from + by * eased;
          if (t < 1) requestAnimationFrame(step);
        };
        step();
      }, ms * SLOW);
    await this.wait(ms);
  }

  /** Marks this moment as the clip's still picture. */
  still() {
    this.stillAt = Date.now() / 1000;
  }

  /** Presses, moves in small steps and releases, so the app sees a real drag. */
  async drag(
    selector: string,
    by: [number, number],
    frame: Frame,
    at?: [number, number],
    ms = 900,
  ) {
    await this.moveTo(selector, frame, at);
    const [x0, y0] = this.at;
    await this.page.mouse.down();
    await this.wait(120);
    const start = Date.now();
    for (let t = 0; t < 1;) {
      t = Math.min(1, (Date.now() - start) / (ms * SLOW));
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      this.at = [x0 + by[0] * eased, y0 + by[1] * eased];
      await this.page.mouse.move(...this.at);
      await this.page.evaluate(([x, y]) => {
        const el = document.querySelector<HTMLElement>('#cursor')!;
        el.getAnimations().forEach((a) => a.cancel());
        el.style.transform = `translate(${x}px,${y}px)`;
      }, this.at);
    }
    await this.wait(250);
    await this.page.mouse.up();
  }

  /** How large the page is drawn right now, to turn the app's pixels into the screen's. */
  scaleNow() {
    return this.page.evaluate(
      () => new DOMMatrix(getComputedStyle(document.querySelector('#camera')!).transform).a,
    );
  }

  /** Opens the form and waits until it's filled in. */
  async openForm(): Promise<Frame> {
    await this.click('tachion-root .bubble');
    const form = await this.form();
    await form.getByLabel('Company', { exact: true }).waitFor();
    return form;
  }

  /** Shows the options page in the drawn window. */
  async openOptions(): Promise<Frame> {
    const id = new URL(this.page.context().serviceWorkers()[0]!.url()).host;
    await this.page.evaluate((src) => {
      const camera = document.querySelector('#camera')!;
      const frame = Object.assign(document.createElement('iframe'), { src });
      frame.style.cssText = 'width:100%;height:100%;border:0;display:block;color-scheme:normal';
      camera.replaceChildren(frame);
      document.querySelector('#bar span')!.textContent = 'Tachion options';
    }, `chrome-extension://${id}/options.html`);
    for (let i = 0; i < 200; i++) {
      const f = this.page.frames().find((f) => f.url().includes('/options.html'));
      if (f) return f;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('The options page did not open.');
  }

  /** Slides in a table of the tracker with the row Tachion just sent on top. */
  async showTracker() {
    const p = this.mock.created.at(-1)!.properties as Record<string, never>;
    const text = (name: string): string => {
      const v = p[name] as Record<string, unknown> | undefined;
      const rich = (v?.title ?? v?.rich_text) as { text: { content: string } }[] | undefined;
      const many = v?.multi_select as { name: string }[] | undefined;
      const one = (v?.status ?? v?.select) as { name: string } | undefined;
      if (typeof v?.number === 'number') return `$${v.number.toLocaleString('en-US')}`;
      return (
        rich?.map((t) => t.text.content).join('') ??
        many?.map((o) => o.name.trim()).join(', ') ??
        one?.name.trim() ??
        ''
      );
    };
    const all = [
      ['Company', 'Company ', 'Fabrikam', 'Northwind'],
      ['Role', 'Position/Role', 'IT Specialist', 'Product Manager'],
      ['Stage', 'Interview Stage ', 'Applied', 'Applied'],
      ['Location', 'Location ', 'Remote', 'Hybrid, Seattle'],
      ['Contact', 'Contact', '', ''],
    ];
    const columns = this.shape === 'vertical' ? all.slice(0, 3) : all;
    const sent = columns.map((c) => text(c[1]!));
    if (!sent[0] || !sent[1]) throw new Error('The saved row is empty.');
    const rows = [sent, columns.map((c) => c[2]!), columns.map((c) => c[3]!)];
    await this.page.evaluate(
      ([head, rows]) => {
        const el = document.querySelector<HTMLElement>('#tracker')!;
        const make = (tag: string, text = '') =>
          Object.assign(document.createElement(tag), { textContent: text });
        const line = (cells: string[], tag: string) => {
          const tr = document.createElement('tr');
          cells.forEach((c, i) => {
            const cell = make(tag, tag === 'td' && head![i] === 'Stage' ? '' : c);
            if (!cell.textContent && head![i] === 'Stage')
              cell.append(Object.assign(make('span', c), { className: 'stage' }));
            tr.append(cell);
          });
          return tr;
        };
        const table = document.createElement('table');
        table.append(line(head!, 'th'), ...rows!.map((r) => line(r, 'td')));
        el.replaceChildren(make('h2', 'Your tracker'), table);
        el.style.display = 'block';
        document.querySelector('#bar span')!.textContent = 'Job tracker';
        el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], {
          duration: 600,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
        table.rows[1]!.animate(
          [
            { background: 'transparent' },
            { background: '#2f5bd338' },
            { background: 'transparent' },
          ],
          { duration: 1800, delay: 500 },
        );
      },
      [columns.map((c) => c[0]!), rows] as [string[], string[][]],
    );
    await this.wait(600);
  }

  /** The closing card. */
  async end() {
    await this.page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('#end')!;
      el.style.display = 'grid';
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
      document.querySelector<HTMLElement>('#cursor')!.style.display = 'none';
    });
    await this.wait(500);
  }

  async type(text: string, ms = 65) {
    for (const c of text) {
      await this.page.keyboard.type(c);
      await this.wait(ms);
    }
  }

  /** Zooms so the element sits in the middle of the drawn window; `by` is relative to normal. */
  async zoom(by: number, selector?: string, frame?: Frame, ms = 800) {
    const b = selector ? await this.box(selector, frame) : null;
    await this.page.evaluate(
      ([by, cx, cy, ms]) => {
        const cam = document.querySelector<HTMLElement>('#camera')!;
        const view = document.querySelector('#view')!.getBoundingClientRect();
        const now = new DOMMatrix(getComputedStyle(cam).transform);
        const base = Number(cam.dataset.scale);
        const k = base * by!;
        // The point to center, in the page's own coordinates.
        const px = cx! < 0 ? 0 : (cx! - view.x - now.e) / now.a;
        const py = cx! < 0 ? 0 : (cy! - view.y - now.f) / now.a;
        const w = cam.offsetWidth * k;
        const h = cam.offsetHeight * k;
        const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
        const x = clamp(view.width / 2 - px * k, view.width - w);
        const y = clamp(view.height / 2 - py * k, view.height - h);
        const to = `matrix(${k},0,0,${k},${x},${y})`;
        cam.animate([{ transform: getComputedStyle(cam).transform }, { transform: to }], {
          duration: ms!,
          easing: 'cubic-bezier(.5,0,.15,1)',
        });
        cam.style.transform = to;
      },
      [by, b ? b.x + b.w / 2 : -1, b ? b.y + b.h / 2 : -1, ms] as number[],
    );
    await this.wait(ms);
  }
}

interface ExtensionApi {
  storage: { local: { set: (items: object) => Promise<void> } };
}

function build(): string {
  const out = '.output/video';
  execFileSync('npx', ['wxt', 'build'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, WXT_NOTION_BASE: HOST, WXT_ANTHROPIC_BASE: HOST, WXT_E2E_OUT: out },
  });
  const dir = join(ROOT, out, 'chrome-mv3');
  // Only in this build: the options page may be shown inside the drawn window too.
  const file = join(dir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifest.web_accessible_resources[0].resources.push('options.html');
  writeFileSync(file, JSON.stringify(manifest));
  return dir;
}

function stageHtml(shape: Shape): string {
  const s = SHAPES[shape];
  const box = ([l, t, w, h]: readonly number[]) =>
    `left:${l}px;top:${t}px;width:${w}px;height:${h}px`;
  const [cx, cy, cw, cs] = s.caption;
  const [, , w, h] = s.window;
  const css = `<style>
    :root{--k:${s.scale === 2 ? 1.75 : s.scale}}
    #window{${box(s.window)}} #logo{left:${s.logo[0]}px;top:${s.logo[1]}px}
    #caption{left:${cx}px;top:${cy}px;width:${cw}px;font-size:${cs}px}
    #camera{width:${w / s.scale}px;height:${(h - 52) / s.scale}px;transform:scale(${s.scale})}</style>`;
  return readFileSync(join(import.meta.dirname, 'stage.html'), 'utf8')
    .replaceAll('%BLUE%', BRAND.blue)
    .replaceAll('%BLUEDEEP%', BRAND.blueDeep)
    .replace('%LOGO%', markOnBlueSvg(46))
    .replace('%BIGLOGO%', markOnBlueSvg(150))
    .replace('id="camera"', `id="camera" data-scale="${s.scale}"`)
    .replace('</head>', `${css}</head>`);
}

async function record(ext: string, scene: Scene, shape: Shape, theme: Theme) {
  const name = `tachion-${scene.name}-${shape}-${theme}`;
  const [width, height] = SHAPES[shape].size;
  const tmp = mkdtempSync(join(tmpdir(), 'tachion-video-'));
  const mock = await startMockNotion(PORT);
  await fetch(`http://127.0.0.1:${PORT}/v1/data_sources/ds-mock`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer test-token' },
    body: JSON.stringify({ title: [{ plain_text: 'Job tracker' }] }),
  });
  const ctx = await chromium.launchPersistentContext(join(tmp, 'profile'), {
    channel: 'chromium',
    viewport: { width, height },
    colorScheme: theme,
    args: [
      `--disable-extensions-except=${ext}`,
      `--load-extension=${ext}`,
      `--host-resolver-rules=MAP jobs.wingtip.example:80 127.0.0.1:${PORT}`,
      '--hide-scrollbars',
    ],
  });
  try {
    const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
    await worker.evaluate(async (settings) => {
      const { storage } = (globalThis as unknown as { chrome: ExtensionApi }).chrome;
      await storage.local.set({ settings });
    }, scene.settings);
    // The app's timers run at the same a third of the speed as its animations.
    await ctx.addInitScript((slow) => {
      const real = window.setTimeout;
      window.setTimeout = ((fn: TimerHandler, ms = 0, ...rest: unknown[]) =>
        real(fn, ms * slow, ...rest)) as typeof window.setTimeout;
    }, SLOW);
    await ctx.route(`${HOST}/job/**`, (r) =>
      r.fulfill({ contentType: 'text/html', body: stageHtml(shape) }),
    );

    const page = await ctx.newPage();
    const slowDown = async (cdp: CDPSession) => {
      await cdp.send('Animation.enable');
      await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
    };
    // The panel is a frame of its own, with its own animation clock.
    page.on('framenavigated', (f) => {
      if (f !== page.mainFrame()) void ctx.newCDPSession(f).then(slowDown, () => {});
    });
    const cdp = await ctx.newCDPSession(page);
    await slowDown(cdp);
    await page.goto(`${HOST}/job/junior-data-analyst`);
    await page.locator('tachion-root .bubble').waitFor();
    await page.evaluate(() =>
      document.querySelector('#camera')!.append(document.querySelector('tachion-root')!),
    );

    const stage = new Stage(page, mock, shape);
    await scene.prepare?.(stage);

    const frames: { file: string; at: number }[] = [];
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = join(tmp, `${String(frames.length).padStart(5, '0')}.jpg`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      // Chrome may leave the time out; frames must never run backwards.
      const at = metadata.timestamp ?? Date.now() / 1000;
      frames.push({ file, at: Math.max(at, frames.at(-1)?.at ?? 0) });
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95 });
    await scene.run(stage).catch(async (err: unknown) => {
      const shot = join(ROOT, 'media', `failed-${name}.png`);
      await page.screenshot({ path: shot }).catch(() => {});
      throw new Error(`${name} went wrong; the screen is in ${shot}`, { cause: err });
    });
    await cdp.send('Page.stopScreencast');
    if (!frames.length) throw new Error(`${name}: no frames were captured.`);
    const end = Math.max(Date.now() / 1000, frames.at(-1)!.at);

    // Frames can arrive slightly out of order.
    frames.sort((a, b) => a.at - b.at);
    // Each frame lasts until the next one was drawn, that much faster than it happened.
    const list = frames
      .map(
        (f, i) =>
          `file '${f.file}'\nduration ${Math.max(0.0001, ((frames[i + 1]?.at ?? end) - f.at) / SLOW).toFixed(5)}`,
      )
      .join('\n');
    writeFileSync(join(tmp, 'list.txt'), `${list}\nfile '${frames.at(-1)!.file}'\n`);
    mkdirSync(join(ROOT, 'media'), { recursive: true });
    const out = join(ROOT, 'media', `${name}.mp4`);
    const ffmpeg = (...args: string[]) =>
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
    ffmpeg(
      ...['-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt')],
      // The list repeats the last frame, which would hold it for twice as long.
      ...['-t', ((end - frames[0]!.at) / SLOW).toFixed(3)],
      ...['-vf', `fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '18'],
      ...['-movflags', '+faststart', '-an', out],
    );
    const seconds = (end - frames[0]!.at) / SLOW;
    const still = String(Math.max(0, stage.stillAt ? (stage.stillAt - frames[0]!.at) / SLOW : 0));
    ffmpeg('-ss', still, '-i', out, '-frames:v', '1', '-update', '1', out.replace('.mp4', '.png'));
    if (shape === 'wide' && scene.name !== 'main') {
      const docs = join(ROOT, 'docs', 'media');
      mkdirSync(docs, { recursive: true });
      const small = join(docs, `${scene.name}-${theme}`);
      const size = 'scale=800:-1:flags=lanczos';
      ffmpeg(
        '-ss',
        still,
        '-i',
        out,
        '-vf',
        size,
        '-frames:v',
        '1',
        '-update',
        '1',
        `${small}.png`,
      );
      ffmpeg(
        ...['-i', out, '-filter_complex'],
        `fps=20,${size},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
        ...['-loop', '0', `${small}.gif`],
      );
    }
    console.log(
      `${name}: ${seconds.toFixed(1)} s, ${(frames.length / seconds).toFixed(0)} drawn frames per second`,
    );
  } finally {
    await ctx.close();
    await mock.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
const pick = <T extends string>(all: T[]) => {
  const chosen = all.filter((a) => args.includes(a));
  return chosen.length ? chosen : all;
};
const known = [...SCENES.map((s) => s.name), ...Object.keys(SHAPES), 'light', 'dark'];
const unknown = args.filter((a) => !known.includes(a));
if (unknown.length) throw new Error(`Unknown: ${unknown.join(', ')}. Use ${known.join(', ')}.`);

const ext = build();
const todo = pick(SCENES.map((s) => s.name)).flatMap((name) =>
  pick(Object.keys(SHAPES) as Shape[]).flatMap((shape) =>
    pick<Theme>(['light', 'dark']).map((theme) => ({ name, shape, theme })),
  ),
);
// One at a time, or frames get lost; a scene that goes wrong doesn't stop the others.
const failed: string[] = [];
for (const { name, shape, theme } of todo) {
  const scene = SCENES.find((s) => s.name === name)!;
  await record(ext, scene, shape, theme).catch((err: Error) => {
    failed.push(`${err.message}\n  ${String((err.cause as Error)?.message ?? '').split('\n')[0]}`);
  });
}
if (failed.length) {
  console.error(failed.join('\n'));
  process.exitCode = 1;
}
