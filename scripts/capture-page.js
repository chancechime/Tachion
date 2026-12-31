/**
 * Saves the job posting on screen as one JSON file for the accuracy test
 * (docs/accuracy-test.md). Paste all of this into the DevTools Console (Dia or Chrome) and
 * press Enter. It only reads the page and downloads a file: nothing is sent anywhere.
 *
 * Posting inside a frame (a company page that embeds Greenhouse, Ashby or Lever): choose that
 * frame in the menu at the top of the Console that says "top", then paste.
 */
(() => {
  const html = `<!doctype html>\n${document.documentElement.outerHTML}`;
  // The same text Tachion reads: what the page shows, not hidden code.
  const text = document.body?.innerText ?? '';
  const framed = window.top !== window;
  const now = new Date();

  const capture = {
    format: 'tachion-capture',
    version: 1,
    url: location.href,
    framed,
    capturedAt: now.toISOString(),
    // Lets the import notice if the saved page reads differently outside the browser.
    check: {
      h1: (document.querySelector('h1')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      jsonLd: document.querySelectorAll('script[type="application/ld+json"]').length,
    },
    html,
    text,
  };

  const host = location.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '') || 'page';
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const name = `tachion-capture-${host}-${stamp}.json`;

  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(capture)], { type: 'application/json' }),
  );
  link.download = name;
  // Never added to the page, so the page's own click handlers don't see it.
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);

  const notes = [];
  if (text.trim().length < 400)
    notes.push('Very little text. Wait until the posting has loaded, then run this again.');
  if (!framed) {
    const inner = [...document.querySelectorAll('iframe')]
      .map((f) => f.src)
      .find((src) => /^https:\/\/([^/]+\.)?(greenhouse\.io|ashbyhq\.com|lever\.co)\//.test(src));
    if (inner)
      notes.push(
        `This page has a frame from ${new URL(inner).hostname}. If the posting is in it, choose that frame in the Console's "top" menu and run this again.`,
      );
  }
  return [`Saved ${name} (${Math.round(html.length / 1024)} KB).`, ...notes].join('\n');
})();
