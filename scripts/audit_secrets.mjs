import fs from "node:fs";
import path from "node:path";

const SECRET_PATTERNS = [
  { name: "MongoDB URI with creds", regex: /mongodb(?:\+srv)?:\/\/[^:]+:[^@]+@[^\s"'\`]+/i },
  { name: "Private Key", regex: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/ },
  { name: "Google API Key", regex: /AIza[0-9A-Za-z-_]{35}/ },
  { name: "Generic Secret Assignment", regex: /(?:password|passwd|pwd|secret|token|api_?key)\s*[:=]\s*["'`][A-Za-z0-9_\-.~+/=]{12,}["'`]/i },
];

const IGNORED_DIRS = new Set([".git", "node_modules", ".next", "dist", "coverage", ".freebuff", ".gitnexus", "reports"]);

const hits = [];

function scan(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (IGNORED_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      scan(full);
    } else {
      if (ent.name.startsWith(".env") || ent.name === "package-lock.json" || ent.name.endsWith(".xlsx")) continue;
      try {
        const content = fs.readFileSync(full, "utf8");
        for (const pattern of SECRET_PATTERNS) {
          const match = content.match(pattern.regex);
          if (match) {
            // Mask the match
            const raw = match[0];
            const masked = raw.slice(0, 10) + "***" + raw.slice(-4);
            hits.push({ file: full, pattern: pattern.name, masked });
          }
        }
      } catch {}
    }
  }
}

scan(".");
console.log(`Scan completed. Found ${hits.length} potential hits:`);
for (const h of hits) {
  console.log(`- [${h.pattern}] ${h.file} (Sample: ${h.masked})`);
}
