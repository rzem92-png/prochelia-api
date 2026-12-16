import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("low-severity refund checks are never automatically resolved", () => {
  assert.match(source, /SIMPLE_REFUND_CHECK:\{category:'PAYMENT',severity:'LOW',auto:0,manager:1/);
  assert.match(source, /'verify_refund_eligibility','propose_resolution','manager_approval','notify','journal'/);
  assert.doesNotMatch(source, /SIMPLE_REFUND_CHECK:[^\n]*prepare_or_execute_allowed_action/);
});

test("existing permissive refund rules are hardened when the support schema is initialized", () => {
  assert.match(source, /UPDATE copilot_resolution_rules[\s\S]*?auto_allowed=0, manager_approval_required=1[\s\S]*?WHERE scenario_key='SIMPLE_REFUND_CHECK'/);
});

test("caller-supplied execution_verified cannot mark a support case resolved", () => {
  assert.match(source, /const verified=false;/);
  assert.doesNotMatch(source, /const verified=String\(context\?\.execution_verified/);
  assert.match(source, /NO_VERIFIED_DOWNSTREAM_ACTION/);
});

test("support creation derives manager approval from the persisted rule and does not resolve refunds inline", () => {
  assert.match(source, /const auto=Number\(rule\?\.auto_allowed\|\|0\)===1/);
  assert.match(source, /const requiresManager=Number\(rule\?\.manager_approval_required\|\|1\)===1 \|\| !auto/);
  assert.match(source, /if\(auto\)\{\s*autoResult=await supportAutoResolve/);
});
