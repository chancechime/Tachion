/**
 * Renders the extension icons and store images from lib/brand.ts with Playwright's Chromium.
 * Run: npm run assets   (writes public/icon/*.png and assets/store/*.png; commit the results)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { BRAND, GLYPH_SVG, MARK_16_SVG, markOnBlueSvg, markSvg } from '../lib/brand.ts';

const root = join(import.meta.dirname, '..');
const iconDir = join(root, 'public', 'icon');
const storeDir = join(root, 'assets', 'store');
mkdirSync(iconDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif`;
const page = (body: string, css = '') =>
  `<!doctype html><html><head><style>html,body{margin:0;background:transparent}
  body{font-family:${FONT};-webkit-font-smoothing:antialiased}${css}</style></head><body>${body}</body></html>`;

const onBlue = (size: number) => `<span style="display:flex">${markOnBlueSvg(size)}</span>`;

const formCard = `
<div class="card">
  <div class="bar"><span class="mini">${markSvg(18)}</span><b>Tachion</b><span class="x">✕</span></div>
  <div class="link">jobs.ashbyhq.com/northwind/e750f0c5…</div>
  <label>Company <i>Claude</i></label><div class="in">Northwind Labs</div>
  <label>Position/Role</label><div class="in"><span class="chip">Associate Product Manager</span></div>
  <label>Work type</label><div class="seg"><span class="on">Hybrid</span><span>Remote</span><span>On-site</span></div>
  <div class="row"><div><label>Base <i>Claude</i></label><div class="in">PRODUCT</div></div>
  <div><label>Salary</label><div class="in">$95,000.00</div></div></div>
  <label>Notes <i>Claude</i></label><div class="in notes">Pay: $95k–$110k · Benefits: medical, 401(k)<br>Schedule: hybrid, 3 days in office</div>
  <div class="save">Save to Notion</div>
</div>`;

const cardCss = `
.card{width:380px;background:#fff;border-radius:14px;padding:16px 18px 18px;color:#1f1f1d;font-size:13px;
  box-shadow:0 30px 60px rgb(8 20 60/.35),0 0 0 1px rgb(0 0 0/.06)}
.bar{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:14px}.bar .x{margin-left:auto;color:#999}
.mini{display:flex}.link{color:#6b6b66;font-size:11px;margin-bottom:10px}
label{display:block;font-size:11px;color:#6b6b66;margin:8px 0 4px;font-weight:600}
label i{font-style:normal;font-size:10px;background:${BRAND.blueSoft};color:${BRAND.blue};border-radius:4px;padding:1px 5px;margin-left:4px}
.in{border:1px solid #dcdcd7;border-radius:6px;padding:7px 9px;background:#fff}
.chip{background:${BRAND.blueSoft};color:${BRAND.blueDeep};border-radius:4px;padding:2px 6px;font-size:12px}
.seg{display:flex;gap:6px}.seg span{flex:1;text-align:center;border:1px solid #dcdcd7;border-radius:6px;padding:6px 0}
.seg .on{background:${BRAND.blue};border-color:${BRAND.blue};color:#fff}
.row{display:flex;gap:10px}.row>div{flex:1}.notes{line-height:1.45;color:#3a3a37}
.save{margin-top:14px;background:${BRAND.blue};color:#fff;text-align:center;border-radius:8px;padding:10px;font-weight:600}`;

const heroCss = (w: number, h: number) => `
.hero{width:${w}px;height:${h}px;position:relative;overflow:hidden;color:#fff;
  background:radial-gradient(120% 140% at 0% 0%, #3d6cf0 0%, ${BRAND.blue} 45%, ${BRAND.blueDeep} 100%)}
.hero::after{content:'';position:absolute;inset:0;background-image:radial-gradient(rgb(255 255 255/.08) 1px,transparent 1px);background-size:22px 22px}
.word{font-weight:800;letter-spacing:-.02em}
.tag{opacity:.92}.tag b{color:${BRAND.jot};font-weight:700}`;

const jobs: { file: string; w: number; h: number; html: string }[] = [
  { file: join(iconDir, '16.png'), w: 16, h: 16, html: page(MARK_16_SVG) },
  ...[32, 48].map((s) => ({ file: join(iconDir, `${s}.png`), w: s, h: s, html: page(markSvg(s)) })),
  // Chrome's guideline: 128px icon with ~96–112px of artwork and transparent padding.
  {
    file: join(iconDir, '128.png'),
    w: 128,
    h: 128,
    html: page(`<div style="padding:8px">${markSvg(112)}</div>`),
  },
  {
    file: join(storeDir, 'promo-440x280.png'),
    w: 440,
    h: 280,
    html: page(
      `<div class="hero" style="display:flex;align-items:center;gap:22px;padding:0 36px;box-sizing:border-box">
        <div style="position:relative;z-index:1">${onBlue(96)}</div>
        <div style="position:relative;z-index:1">
          <div class="word" style="font-size:44px">Tachion</div>
          <div class="tag" style="font-size:17px;margin-top:6px;line-height:1.35">Quick-note every job<br>application to <b>Notion</b>.</div>
        </div></div>`,
      heroCss(440, 280),
    ),
  },
  {
    file: join(storeDir, 'marquee-1400x560.png'),
    w: 1400,
    h: 560,
    html: page(
      `<div class="hero">
        <div style="position:absolute;left:96px;top:120px;z-index:1;width:640px">
          <div style="display:flex;align-items:center;gap:18px">${onBlue(76)}<span class="word" style="font-size:64px">Tachion</span></div>
          <div class="tag" style="font-size:30px;margin-top:22px;line-height:1.3">Quick-note every job application<br>to <b>Notion</b>, right from the posting.</div>
          <div style="margin-top:28px;font-size:18px;opacity:.8">Prefilled from the page · Claude fills the gaps · One click to save</div>
        </div>
        <div style="position:absolute;right:120px;top:44px;z-index:1;transform:rotate(-2deg)">${formCard}</div>
        <div style="position:absolute;right:86px;bottom:40px;z-index:2;width:64px;height:64px;display:grid;place-items:center;background:${BRAND.blue};border-radius:50%;box-shadow:0 10px 24px rgb(0 0 0/.35)">${GLYPH_SVG}</div>
      </div>`,
      heroCss(1400, 560) + cardCss,
    ),
  },
  {
    file: join(storeDir, 'screenshot-1280x800.png'),
    w: 1280,
    h: 800,
    html: page(
      `<div class="hero" style="background:#eef1f6">
        <div style="position:absolute;inset:40px 40px 40px 40px;background:#fff;border-radius:12px;box-shadow:0 1px 3px rgb(0 0 0/.1);color:#1f1f1d;padding:48px 56px;box-sizing:border-box">
          <div style="font-size:13px;color:#6b6b66">Northwind Labs · Careers</div>
          <div style="font-size:34px;font-weight:700;margin:8px 0 6px">Associate Product Manager</div>
          <div style="color:#6b6b66;font-size:15px">El Segundo, CA · Hybrid · $95,000 – $110,000</div>
          ${[92, 80, 86, 60, 88, 74, 40].map((w) => `<div style="height:12px;border-radius:6px;background:#eceae6;width:${w * 6}px;margin-top:18px"></div>`).join('')}
        </div>
        <div style="position:absolute;right:72px;top:72px;z-index:1">${formCard}</div>
      </div>`,
      heroCss(1280, 800) + cardCss + '.hero::after{display:none}',
    ),
  },
];

const browser = await chromium.launch();
const tab = await browser.newPage();
for (const job of jobs) {
  await tab.setViewportSize({ width: job.w, height: job.h });
  await tab.setContent(job.html);
  const png = await tab.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width: job.w, height: job.h },
  });
  writeFileSync(job.file, png);
  console.log('wrote', job.file.replace(`${root}/`, ''));
}
await browser.close();
