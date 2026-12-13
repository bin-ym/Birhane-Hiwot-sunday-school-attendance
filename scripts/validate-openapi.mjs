#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const specPath = resolve(process.cwd(), "src/lib/openapi.json");

function resolveRef(root, ref) {
  if (!ref.startsWith("#/")) return true;
  const parts = ref.slice(2).split("/");
  let current = root;
  for (const part of parts) {
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (current == null || typeof current !== "object" || !(key in current)) {
      return false;
    }
    current = current[key];
  }
  return true;
}

function collectRefs(node, refs = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") {
        refs.push(value);
      } else {
        collectRefs(value, refs);
      }
    }
  }
  return refs;
}

const raw = readFileSync(specPath, "utf8");
const spec = JSON.parse(raw);

const errors = [];
if (!spec.openapi || !String(spec.openapi).startsWith("3.")) {
  errors.push(`Unsupported or missing openapi version: ${spec.openapi}`);
}
if (!spec.info?.title || !spec.info?.version) {
  errors.push("Missing info.title or info.version");
}
const pathCount = spec.paths ? Object.keys(spec.paths).length : 0;
if (pathCount === 0) {
  errors.push("No paths defined in OpenAPI spec");
}

const refs = collectRefs(spec);
const brokenRefs = refs.filter((ref) => !resolveRef(spec, ref));
if (brokenRefs.length > 0) {
  errors.push(`Broken $ref targets: ${[...new Set(brokenRefs)].join(", ")}`);
}

if (errors.length > 0) {
  console.error("OpenAPI validation failed:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `OpenAPI valid (${spec.openapi}): ${pathCount} path(s), ${refs.length} $ref(s) verified.`,
);
