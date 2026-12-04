import fs from "node:fs";
import path from "node:path";

function getRoutes(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach((file) => {
    file = path.join(dir, file);
    const stat = fs.statSync(file);
    if (stat && stat.isDirectory()) {
      results = results.concat(getRoutes(file));
    } else if (file.endsWith("route.ts") || file.endsWith("route.js")) {
      results.push(file);
    }
  });
  return results;
}

const routes = getRoutes("src/app/api");
const publicExpected = [
  "src/app/api/auth/[...nextauth]/route.ts",
  "src/app/api/mobile/auth/route.ts",
  "src/app/api/health/route.ts",
  "src/app/api/setup/super-admin/route.ts",
  "src/app/api/sentry-example-api/route.ts",
];

const report = [];

for (const r of routes) {
  const norm = r.replace(/\\/g, "/");
  const content = fs.readFileSync(r, "utf8");
  const hasRequireAuth = /requireAuth|requireRole|requireSuperAdmin|requireWriteAccess|requirePermission/i.test(content);
  const hasGetServerSession = /getServerSession|getToken/i.test(content);
  const hasCronSecret = /CRON_SECRET|Bearer/i.test(content);
  const hasAnyAuth = hasRequireAuth || hasGetServerSession || hasCronSecret;

  // Check exported HTTP methods
  const methods = [];
  ["GET", "POST", "PUT", "PATCH", "DELETE"].forEach((m) => {
    if (new RegExp(`export\\s+async\\s+function\\s+${m}\\b`).test(content)) {
      methods.push(m);
    }
  });

  report.push({
    file: norm.replace("src/app/api/", ""),
    methods: methods.join(", "),
    hasAnyAuth,
    isPublicExpected: publicExpected.some((p) => norm.includes(p.replace(/\\/g, "/"))),
    notes: hasRequireAuth ? "requireAuth" : hasGetServerSession ? "session" : hasCronSecret ? "secret" : "NONE",
  });
}

console.log("Unauthenticated or Publicly Accessible API Routes:");
for (const item of report) {
  if (!item.hasAnyAuth || item.isPublicExpected) {
    console.log(`- ${item.file} [${item.methods}] -> Auth: ${item.notes} (Expected public: ${item.isPublicExpected})`);
  }
}
