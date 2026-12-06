// Builds public/index.html from the template, checks.json, hosts.json and results/*.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));

const checks = read("checks.json");
const hosts = read("hosts.json");
const results = {};
for (const h of hosts) {
  const f = path.join(root, "results", `${h.id}.json`);
  if (fs.existsSync(f)) results[h.id] = JSON.parse(fs.readFileSync(f, "utf8"));
}

// Escape "<" so report text can never close the script tag it sits in.
const data = JSON.stringify({ checks, hosts, results, builtAt: new Date().toISOString() }).replace(/</g, "\\u003c");
const html = fs.readFileSync(path.join(root, "site", "template.html"), "utf8").replace("/*__DATA__*/null", data);

fs.mkdirSync(path.join(root, "public"), { recursive: true });
fs.writeFileSync(path.join(root, "public", "index.html"), html);
console.log(`Built public/index.html: ${Object.keys(results).length} of ${hosts.length} hosts with results`);
