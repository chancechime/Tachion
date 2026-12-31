# Ollama trial results

Throwaway test, 2026-12-31. Ollama 0.40.26, Playwright Chromium 160, Mac with A18 Pro and 8 GB of memory. Not yet tested in Dia.

## Access: works

Ollama answers 403 to `chrome-extension://` origins. Removing the header with a dynamic rule fixes it, from a form tab and from an iframe panel on an https page. The panel's empty `allow` attribute needed no change.

- Permissions: `declarativeNetRequestWithHostAccess`, plus host access to `http://127.0.0.1/*`.
- Rule: `modifyHeaders`, remove `origin`; condition `initiatorDomains: [runtime.id]`, `urlFilter: '|http://127.0.0.1:11434/'`, `resourceTypes: ['xmlhttprequest']`.
- With the rule on, a page on example.com still couldn't reach Ollama: the browser blocked it before any request was sent. Ollama also answers 403 to that origin directly.

## Speed: not usable on this Mac with everyday apps open

| Model                 | Window | Free memory before | Result                                                                         |
| --------------------- | ------ | ------------------ | ------------------------------------------------------------------------------ |
| qwen3.5:4b, 4.0 GB    | 8192   | 29%                | Loaded in 28 s; 4,571-token prompt unfinished at 150 s; free memory fell to 2% |
| granite4.2:3b, 2.2 GB | 8192   | 32%                | Stopped while loading: free memory fell to 6% (limit 10%)                      |
| granite4.2:3b, 2.2 GB | 4096   | 37%                | Stopped while loading: free memory fell to 4% (limit 10%)                      |

No posting was completed, so accuracy and normal reading speed are unknown. The apps open during the last run included Dia, Figma, VS Code, Notion, Spotify and Granola.
