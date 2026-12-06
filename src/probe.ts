/**
 * MCP Apps host probe: checks which MCP Apps features the current host supports
 * and builds a JSON report for the compatibility page.
 */
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import checks from "../checks.json";
import "./global.css";
import "./probe.css";

const PROBE_VERSION = "0.1.0";
const DECLARED_ORIGIN = "https://tile.openstreetmap.org";
const DECLARED_IMAGE = `${DECLARED_ORIGIN}/0/0/0.png`;
const UNDECLARED_IMAGE =
  "https://upload.wikimedia.org/wikipedia/commons/4/47/PNG_transparency_demonstration_1.png";
const SAMPLE_URI = "probe://sample/readme.txt";
const WAIT_MS = 5000;

type Status = "pass" | "partial" | "fail" | "na" | "inconclusive" | "pending";
interface Result {
  status: Status;
  detail: string;
}

const results: Record<string, Result> = {};

// Record CSP violations so a CSP block can be told apart from a network failure.
const cspViolations: { uri: string; directive: string }[] = [];
document.addEventListener("securitypolicyviolation", (e) => {
  cspViolations.push({ uri: e.blockedURI, directive: e.effectiveDirective });
});
function cspBlocked(url: string): string | undefined {
  const host = new URL(url).host;
  return cspViolations.find((v) => v.uri.includes(host))?.directive;
}
const tick = () => new Promise((r) => setTimeout(r, 50));
let label: string | undefined;
let testedAt = new Date().toISOString();

// ---------- helpers ----------

function withTimeout<T>(p: Promise<T>, ms = WAIT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function set(id: string, status: Status, detail: string) {
  results[id] = { status, detail };
  render();
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function loadImage(img: HTMLImageElement, src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), WAIT_MS);
    img.onload = () => {
      clearTimeout(t);
      resolve(true);
    };
    img.onerror = () => {
      clearTimeout(t);
      resolve(false);
    };
    img.src = `${src}?probe=${Date.now()}`;
  });
}

// ---------- rendering ----------

const STATUS_TEXT: Record<Status, string> = {
  pass: "Pass",
  partial: "Partial",
  fail: "Fail",
  na: "Not offered",
  inconclusive: "Inconclusive",
  pending: "…",
};

function rowsFor(tbody: HTMLElement, manual: boolean) {
  tbody.replaceChildren(
    ...checks
      .filter((c) => (c.group === "Manual") === manual)
      .map((c) => {
        const r = results[c.id] ?? { status: manual ? "na" : "pending", detail: manual ? "Not run yet" : "" };
        const tr = document.createElement("tr");
        const name = document.createElement("td");
        name.textContent = c.label;
        name.title = c.how;
        const st = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = `badge ${r.status}`;
        badge.textContent = STATUS_TEXT[r.status];
        st.append(badge);
        const d = document.createElement("td");
        d.className = "detail";
        d.textContent = r.detail;
        tr.append(name, st, d);
        return tr;
      }),
  );
}

function buildReport() {
  const host = app.getHostVersion();
  return {
    probeVersion: PROBE_VERSION,
    testedAt,
    label: label ?? null,
    host: { name: host?.name ?? null, version: host?.version ?? null },
    browserUserAgent: navigator.userAgent,
    hostCapabilities: app.getHostCapabilities() ?? null,
    results,
  };
}

function render() {
  rowsFor(document.querySelector("#auto-table tbody")!, false);
  rowsFor(document.querySelector("#manual-table tbody")!, true);
  const counts = { pass: 0, partial: 0, fail: 0, na: 0 };
  for (const r of Object.values(results)) if (r.status in counts) counts[r.status as keyof typeof counts]++;
  document.getElementById("summary")!.textContent =
    `${counts.pass} pass · ${counts.partial} partial · ${counts.fail} fail · ${counts.na} not offered`;
  (document.getElementById("report") as HTMLTextAreaElement).value = JSON.stringify(buildReport(), null, 2);
}

function applyContext(ctx: McpUiHostContext) {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

// ---------- app setup (handlers before connect) ----------

const app = new App({ name: "MCP Apps Host Probe", version: PROBE_VERSION });
const gotInput = deferred<void>();
const gotResult = deferred<boolean>();

app.ontoolinput = (params) => {
  const a = (params.arguments ?? {}) as { label?: string };
  if (a.label) label = a.label;
  gotInput.resolve();
};
app.ontoolresult = (result) => {
  const sc = result.structuredContent as { label?: string } | undefined;
  if (sc?.label) label = sc.label;
  gotResult.resolve(Boolean(sc));
};
app.onhostcontextchanged = (ctx) => applyContext(ctx);
app.onteardown = async () => ({});
app.onerror = (e) => console.error("[probe]", e);

// ---------- automatic checks ----------

function checkContext() {
  const ctx = app.getHostContext() ?? {};
  applyContext(ctx);
  const has = (v: unknown) => v !== undefined && v !== null;

  set("ctx.theme", ctx.theme ? "pass" : "na", ctx.theme ? String(ctx.theme) : "not provided");
  const vars = Object.keys(ctx.styles?.variables ?? {}).length;
  set("ctx.styles", vars > 0 ? "pass" : "na", `${vars} variables`);
  set("ctx.fonts", ctx.styles?.css?.fonts ? "pass" : "na", ctx.styles?.css?.fonts ? "provided" : "not provided");
  set("ctx.displayMode", ctx.displayMode ? "pass" : "na", ctx.displayMode ?? "not provided");
  const modes = ctx.availableDisplayModes ?? [];
  set("ctx.availableDisplayModes", modes.length ? "pass" : "na", modes.length ? modes.join(", ") : "not provided");
  set(
    "ctx.containerDimensions",
    has(ctx.containerDimensions) ? "pass" : "na",
    has(ctx.containerDimensions) ? JSON.stringify(ctx.containerDimensions) : "not provided",
  );
  const loc = [ctx.locale, ctx.timeZone].filter(Boolean);
  set("ctx.locale", loc.length === 2 ? "pass" : loc.length ? "partial" : "na", loc.join(", ") || "not provided");
  const dev = ctx.deviceCapabilities ? ` (touch: ${ctx.deviceCapabilities.touch}, hover: ${ctx.deviceCapabilities.hover})` : "";
  set("ctx.platform", ctx.platform ? "pass" : "na", ctx.platform ? `${ctx.platform}${dev}` : "not provided");
  set(
    "ctx.safeAreaInsets",
    has(ctx.safeAreaInsets) ? "pass" : "na",
    has(ctx.safeAreaInsets) ? JSON.stringify(ctx.safeAreaInsets) : "not provided",
  );
}

async function checkEvents() {
  await withTimeout(gotInput.promise).then(
    () => set("evt.toolInput", "pass", "received"),
    () => set("evt.toolInput", "fail", "not received within 5 s"),
  );
  await withTimeout(gotResult.promise).then(
    (sc) => set("evt.toolResult", sc ? "pass" : "partial", sc ? "received with structuredContent" : "received without structuredContent"),
    () => set("evt.toolResult", "fail", "not received within 5 s"),
  );
}

async function checkServerCalls() {
  const caps = app.getHostCapabilities() ?? {};

  try {
    const sentAt = Date.now();
    const r = await withTimeout(app.callServerTool({ name: "probe_ping", arguments: { sentAt } }));
    const ok = !r.isError && (r.structuredContent as { sentAt?: number } | undefined)?.sentAt === sentAt;
    set("call.appOnlyTool", ok ? "pass" : "fail", ok ? `round trip ${Date.now() - sentAt} ms` : "unexpected result");
  } catch (e) {
    set("call.appOnlyTool", caps.serverTools ? "fail" : "na", errText(e));
  }

  try {
    const r = await withTimeout(app.readServerResource({ uri: SAMPLE_URI }));
    const c = r.contents?.[0] as { text?: string } | undefined;
    set("call.readResource", c?.text ? "pass" : "fail", c?.text ? "sample resource read" : "empty result");
  } catch (e) {
    set("call.readResource", caps.serverResources ? "fail" : "na", errText(e));
  }

  try {
    await withTimeout(
      app.updateModelContext({
        content: [{ type: "text", text: "MCP Apps host probe is running. No action needed." }],
      }),
    );
    set("call.updateModelContext", "pass", caps.updateModelContext ? "advertised and worked" : "worked though not advertised");
  } catch (e) {
    set("call.updateModelContext", caps.updateModelContext ? "fail" : "na", errText(e));
  }

  if (!caps.logging) {
    set("call.sendLog", "na", "host does not advertise logging");
  } else {
    try {
      await app.sendLog({ level: "info", data: "MCP Apps host probe log check" });
      set("call.sendLog", "pass", "sent");
    } catch (e) {
      set("call.sendLog", "fail", errText(e));
    }
  }
}

async function checkNetwork() {
  const okDeclared = await loadImage(document.getElementById("img-declared") as HTMLImageElement, DECLARED_IMAGE);
  await tick();
  if (okDeclared) set("csp.declaredImage", "pass", "loaded");
  else if (cspBlocked(DECLARED_IMAGE)) set("csp.declaredImage", "fail", `blocked by CSP (${cspBlocked(DECLARED_IMAGE)})`);
  else set("csp.declaredImage", "inconclusive", "failed without a CSP violation (network problem?); retest");

  const okUndeclared = await loadImage(document.getElementById("img-undeclared") as HTMLImageElement, UNDECLARED_IMAGE);
  await tick();
  if (okUndeclared) set("csp.undeclaredImage", "fail", "loaded (CSP not enforced)");
  else if (cspBlocked(UNDECLARED_IMAGE)) set("csp.undeclaredImage", "pass", `blocked by CSP (${cspBlocked(UNDECLARED_IMAGE)})`);
  else set("csp.undeclaredImage", "inconclusive", "failed without a CSP violation (network problem?); retest");

  try {
    const res = await withTimeout(fetch(`${DECLARED_IMAGE}?fetch=${Date.now()}`, { cache: "no-store" }));
    set("csp.declaredFetch", res.ok ? "pass" : "partial", `HTTP ${res.status}`);
  } catch (e) {
    await tick();
    const d = cspBlocked(DECLARED_IMAGE + "?fetch") ?? cspViolations.find((v) => v.directive === "connect-src")?.directive;
    if (d) set("csp.declaredFetch", "fail", `blocked by CSP (${d})`);
    else set("csp.declaredFetch", "inconclusive", `${errText(e)}, no CSP violation (network problem?); retest`);
  }

  try {
    const k = "__mcp_probe__";
    localStorage.setItem(k, "1");
    const ok = localStorage.getItem(k) === "1";
    localStorage.removeItem(k);
    set("env.localStorage", ok ? "pass" : "fail", ok ? "read and write worked" : "read back failed");
  } catch (e) {
    set("env.localStorage", "fail", errText(e));
  }
}

// ---------- manual checks ----------

const manual: Record<string, () => Promise<Result>> = {
  "manual.fullscreen": () => displayMode("fullscreen"),
  "manual.pip": () => displayMode("pip"),
  "manual.inline": () => displayMode("inline"),
  "manual.openLink": async () => {
    const r = await app.openLink({ url: "https://modelcontextprotocol.io/extensions/apps/overview" });
    return r.isError ? { status: "fail", detail: "host returned isError" } : { status: "pass", detail: "opened" };
  },
  "manual.downloadFile": async () => {
    const r = await app.downloadFile({
      contents: [
        {
          type: "resource",
          resource: {
            uri: "file:///mcp-apps-probe-report.json",
            mimeType: "application/json",
            text: JSON.stringify(buildReport(), null, 2),
          },
        },
      ],
    });
    return r.isError ? { status: "fail", detail: "host returned isError" } : { status: "pass", detail: "download offered" };
  },
  "manual.sendMessage": async () => {
    const r = await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: "The MCP Apps host probe sent this message as a test. You can ignore it." }],
    });
    return r.isError ? { status: "fail", detail: "host returned isError" } : { status: "pass", detail: "sent" };
  },
};

async function displayMode(mode: "inline" | "fullscreen" | "pip"): Promise<Result> {
  const r = await app.requestDisplayMode({ mode });
  return r.mode === mode
    ? { status: "pass", detail: `now ${r.mode}` }
    : { status: "fail", detail: `host kept ${r.mode}` };
}

document.querySelectorAll<HTMLButtonElement>("[data-manual]").forEach((btn) =>
  btn.addEventListener("click", async () => {
    const id = btn.dataset.manual!;
    const caps = app.getHostCapabilities() ?? {};
    const needs: Record<string, boolean | undefined> = {
      "manual.openLink": Boolean(caps.openLinks),
      "manual.downloadFile": Boolean(caps.downloadFile),
      "manual.sendMessage": Boolean(caps.message),
    };
    const modes = app.getHostContext()?.availableDisplayModes;
    if (id === "manual.fullscreen" || id === "manual.pip") needs[id] = modes?.includes(id === "manual.pip" ? "pip" : "fullscreen");
    set(id, "pending", "running");
    try {
      const r = await withTimeout(manual[id](), 15000);
      set(id, r.status === "fail" && needs[id] === false ? "na" : r.status, r.detail + (needs[id] === false ? " (not advertised by host)" : ""));
    } catch (e) {
      set(id, needs[id] === false ? "na" : "fail", errText(e) + (needs[id] === false ? " (not advertised by host)" : ""));
    }
  }),
);

document.getElementById("copy-btn")!.addEventListener("click", async () => {
  const ta = document.getElementById("report") as HTMLTextAreaElement;
  const status = document.getElementById("copy-status")!;
  try {
    await navigator.clipboard.writeText(ta.value);
    status.textContent = "Copied.";
  } catch {
    ta.select();
    status.textContent = "Clipboard blocked by the host. The text is selected: copy it by hand.";
  }
});
document.getElementById("download-btn")!.addEventListener("click", () =>
  (document.querySelector('[data-manual="manual.downloadFile"]') as HTMLButtonElement).click(),
);

// ---------- run ----------

async function main() {
  render();
  try {
    await app.connect();
  } catch (e) {
    document.getElementById("host-line")!.textContent = `Could not connect to a host: ${errText(e)}`;
    return;
  }
  testedAt = new Date().toISOString();
  const host = app.getHostVersion();
  set("render", "pass", "UI loaded and connected");
  set("handshake", host?.name ? "pass" : "fail", host?.name ? `${host.name} ${host.version ?? ""}`.trim() : "no host info");
  document.getElementById("host-line")!.textContent = host?.name
    ? `Testing ${host.name} ${host.version ?? ""}`.trim()
    : "Testing an unnamed host";

  checkContext();
  await Promise.all([checkEvents(), checkServerCalls(), checkNetwork()]);
}

main();
