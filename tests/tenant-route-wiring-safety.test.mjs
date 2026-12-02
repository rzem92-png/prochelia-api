import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const routeSources = [
  source,
  readFileSync(new URL("../src/v7.js", import.meta.url), "utf8"),
  readFileSync(new URL("../src/v7-routes.js", import.meta.url), "utf8")
];

function extractMap(name) {
  const match = source.match(new RegExp("const\\s+" + name + "\\s*=\\s*\\{([\\s\\S]*?)\\n\\s*\\};"));
  assert.ok(match, "missing pre-dispatch containment map: " + name);
  return new Map([...match[1].matchAll(/(["'])(\/api\/[^"']+)\1\s*:\s*\[([^\]]*)\]/g)]
    .map(entry => [entry[2], [...entry[3].matchAll(/["'](GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)["']/g)].map(method => method[1])]));
}

test("tenant foundation, bootstrap and resource helpers remain unmounted until ownership reconciliation", () => {
  for (const [index, text] of routeSources.entries()) {
    assert.doesNotMatch(text, /(?:from\\s+|import\\s*\\(\\s*|require\\s*\\(\\s*)["'][^"']*tenant-(?:resource-authorization|bootstrap|context)(?:\\.js)?["']/,
      "route source " + index + " must not import candidate tenant authorization/bootstrap/context modules before authenticated ownership proof");
    assert.doesNotMatch(text, /\\b(?:readTenantResource|listTenantResources|bootstrapPersonalTenant)\\s*\\(/,
      "route source " + index + " must not invoke candidate tenant reads or bootstrap writes until authenticated tenant context, historical ownership and IDOR E2E are proven");
  }
});

test("high-risk business, support, finance and personal-data routes remain closed before dispatch", () => {
  const support = extractMap("blockedSupportMethods");
  const operational = extractMap("blockedOperationalMethods");
  const requiredSupport = ["/api/complaints"];
  const requiredOperational = [
    "/api/cases", "/api/ops/case/execute", "/api/quality",
    "/api/finance/entry", "/api/finance/problem",
    "/api/clients", "/api/intervenants", "/api/jobs/process"
  ];
  for (const path of requiredSupport) assert.deepEqual(support.get(path), ["POST"], path + " must remain hard-stopped");
  for (const path of requiredOperational) assert.ok(operational.has(path), path + " must remain hard-stopped");
  const wrapper = source.slice(source.indexOf("const __procheliaProductionSafetyHandle = handle"));
  const supportGuard = wrapper.indexOf("Object.hasOwn(blockedSupportMethods,supportContainmentPath)");
  const operationalGuard = wrapper.indexOf("Object.hasOwn(blockedOperationalMethods,supportContainmentPath)");
  const downstream = wrapper.indexOf("return __procheliaProductionSafetyHandle(request,env)");
  assert.ok(supportGuard >= 0 && operationalGuard > supportGuard && downstream > operationalGuard,
    "sensitive route containment must precede all downstream dispatch");
});
