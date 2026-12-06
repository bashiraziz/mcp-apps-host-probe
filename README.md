# MCP Apps host compatibility

Which [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) features work in which host, tested the same way every time.

The repo is one small Node project with two outputs:

- **The probe** (`app.ts`, `mcp-server.ts`, `src/`): an MCP App served at `/mcp`. When a host runs it, it checks 27 things (host context, display modes, CSP, app-only tools, resources and more) and produces a JSON report.
- **The page** (`site/template.html`): built into `public/index.html` and served at `/`. It turns the reports in `results/` into a hosts × checks grid.

## Deploy to Vercel

Import the GitHub repo at vercel.com/new and deploy. `vercel.json` sets the framework to Express and the build command to `npm run build`, so no other settings are needed. (Without the framework line Vercel sees `vite.config.ts` and deploys a static Vite site with no MCP endpoint.)

After deploying:

- `https://<your-project>.vercel.app/` is the compatibility page
- `https://<your-project>.vercel.app/mcp` is the probe endpoint to add to hosts

The server keeps no state between requests, which fits Vercel Functions. The probe UI is inlined into the server code at build time (`generated/probe-html.ts`), so nothing is read from disk at runtime.

## Run locally

```bash
npm install
npm start          # builds, then serves http://localhost:3001/ (page) and /mcp (probe)
npm run stdio      # after a build: stdio mode for Claude Desktop config, VS Code, Goose
```

Cloud hosts (Claude, ChatGPT) can't reach localhost. Use the Vercel URL, or a tunnel such as `cloudflared tunnel --url http://localhost:3001`.

## Test a host

1. Add the probe endpoint to the host as a connector or remote MCP server.
2. Ask the model to run the MCP Apps host probe, with a label such as "Claude desktop, macOS".
3. Wait about five seconds for the automatic checks, then click the manual checks you want to record.
4. Copy the report into `results/<host-id>.json`. Host ids are listed in `hosts.json`.
5. Commit and push. Vercel rebuilds the page with the new results.

If a host shows only the tool's text and never renders the app, it doesn't support MCP Apps. Record that in the pull request instead of a report.

## How results are graded

| Result | Meaning |
| --- | --- |
| Works | The feature behaved as the spec describes. |
| Partly | It worked in part (for example, locale given but no time zone). |
| Fails | The host offers the feature but it didn't work, or it allowed something it should block. |
| Not offered | The host doesn't advertise the capability or doesn't send that optional context field. |
| Inconclusive | Something failed for a reason the probe can't pin on the host, usually the network. Retest. |

The CSP checks listen for `securitypolicyviolation` events, so a CSP block is reported as a block and a plain network failure is reported as inconclusive rather than a fail.

Check definitions live in `checks.json`; the probe and the page both read it.

## Contributing

New or updated reports are welcome as pull requests. Please include the host version and platform in the label, and don't edit report JSON by hand except to fix the label.

## License

MIT. Maintained by Bashir Aziz ([GitHub](https://github.com/bashiraziz), [LinkedIn](https://www.linkedin.com/in/bashiraziz/)).
