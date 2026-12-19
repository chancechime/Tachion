import { extractFromDocument } from '@/lib/extract';

/**
 * Registered at runtime only: the background injects this into the active tab
 * (activeTab permission) when the form opens. Nothing runs on pages otherwise.
 * The return value of `main` is the result of `scripting.executeScript`.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  registration: 'runtime',
  main() {
    return extractFromDocument(document, location.href);
  },
});
