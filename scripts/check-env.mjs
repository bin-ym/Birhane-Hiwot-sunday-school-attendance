#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const envFiles = [".env.local", ".env"];
const fileVars = {};

for (const file of envFiles) {
  const fullPath = resolve(process.cwd(), file);
  if (!existsSync(fullPath)) continue;
  const lines = readFileSync(fullPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    if (!(key in fileVars)) fileVars[key] = val;
  }
}

const getVar = (name) => process.env[name] ?? fileVars[name] ?? "";

const required = ["MONGODB_URI", "NEXTAUTH_SECRET", "NEXTAUTH_URL"];
const recommended = [
  "QR_SIGNING_SECRET",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "CRON_SECRET",
];

let hasError = false;
console.log("Environment check:");

for (const key of required) {
  const val = getVar(key);
  if (!val) {
    console.error(`  [MISSING] ${key} (required)`);
    hasError = true;
  } else if (key === "NEXTAUTH_SECRET" && val.length < 32) {
    console.warn(`  [WEAK]    ${key} is shorter than 32 characters`);
  } else {
    console.log(`  [OK]      ${key}`);
  }
}

for (const key of recommended) {
  const val = getVar(key);
  if (!val) {
    console.warn(`  [WARN]    ${key} is not set (recommended for production)`);
  } else {
    console.log(`  [OK]      ${key}`);
  }
}

if (hasError) {
  process.exit(1);
}
