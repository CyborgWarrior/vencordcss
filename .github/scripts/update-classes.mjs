import { readdirSync, readFileSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "https://syndishanx.github.io/Update-Classes";
const DRY = process.argv.includes("--dry");
const ROOT = process.argv.find((a, i) => i > 1 && !a.startsWith("--")) ?? ".";

const SAFE_CLASS = /^[A-Za-z0-9_-]+$/;
const TOKEN = /[A-Za-z0-9_-]+/g;
const NEW_FORMAT = /\.([_0-9a-f]{6})[0-9a-f]{10,11}-([A-Za-z0-9_-]+)/g;

async function get(name) {
    const res = await fetch(`${BASE}/${name}`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return (await res.text()).split(/\r?\n/);
}

function walk(dir) {
    return readdirSync(dir).flatMap(entry => {
        if (entry === ".git" || entry === "node_modules" || entry === ".github") return [];
        const path = join(dir, entry);
        return statSync(path).isDirectory() ? walk(path) : path.endsWith(".css") ? [path] : [];
    });
}

const [pairLines, regexLines] = await Promise.all([get("Changes.txt"), get("Regex_Changes.txt")]);

const renames = new Map();
let skipped = 0;
for (let i = 0; i + 1 < pairLines.length; i += 2) {
    const from = pairLines[i];
    const to = pairLines[i + 1];
    if (!from || !to || from === to) continue;
    if (!SAFE_CLASS.test(from) || !SAFE_CLASS.test(to)) { skipped++; continue; }
    renames.set(from, to);
}
const regexMarkers = regexLines.filter(Boolean);
console.log(`${renames.size} class renames, ${regexMarkers.length} regex markers, ${skipped} unsafe lines ignored`);

const report = [];
for (const file of walk(ROOT)) {
    const before = readFileSync(file, "utf8");
    let after = before;
    let count = 0;

    if (regexMarkers.some(marker => after.includes(marker))) {
        after = after.replace(NEW_FORMAT, (_, hash, name) => { count++; return `.${name}_${hash}`; });
    }
    after = after.replace(TOKEN, token => {
        const next = renames.get(token);
        if (!next) return token;
        count++;
        return next;
    });

    if (after === before) continue;
    if (!DRY) writeFileSync(file, after);
    report.push(`- \`${file}\`: ${count} class${count === 1 ? "" : "es"} updated`);
}

const summary = report.length ? report.join("\n") : "No outdated classes found.";
console.log(summary);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${report.length > 0}\n`);
if (process.env.SUMMARY_FILE) writeFileSync(process.env.SUMMARY_FILE, summary);
