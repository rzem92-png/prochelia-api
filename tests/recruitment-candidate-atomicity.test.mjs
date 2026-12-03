import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("candidate creation validates identity, qualifications, score and radius", () => {
  const start = source.indexOf("async function recruitmentCandidateCreate(request,env){");
  const end = source.indexOf("\nasync function recruitmentSheet", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  for (const code of ["INVALID_CANDIDATE_IDENTITY","INVALID_CANDIDATE_QUALIFICATIONS","INVALID_CANDIDATE_SCORE","INVALID_CANDIDATE_RADIUS"]) {
    assert.ok(body.includes(code), `missing validation: ${code}`);
  }
  assert.match(body, /rawQualifications\.length>30/);
  assert.match(body, /radiusInput>500/);
});

test("candidate and initial screening task are inserted in one D1 batch", () => {
  const start = source.indexOf("async function recruitmentCandidateCreate(request,env){");
  const end = source.indexOf("\nasync function recruitmentSheet", start);
  const body = source.slice(start, end);
  assert.match(body, /await env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO recruitment_candidates/);
  assert.match(body, /INSERT INTO recruitment_tasks/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==3"));
  assert.ok(body.includes("results.some"));
  assert.doesNotMatch(body, /await journal/);
  assert.doesNotMatch(body, /INSERT INTO recruitment_candidates[\s\S]*?\.run\(\)[\s\S]*?INSERT INTO recruitment_tasks/);
});


test("commercial prospect and mandatory audit are inserted in one checked D1 batch", () => {
  const start = source.indexOf("async function commercialProspectCreate(request,env){");
  const end = source.indexOf("\nasync function commercialProspectSheet", start);
  assert.ok(start >= 0 && end > start, "commercial prospect handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO commercial_prospects/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("results.some"));
  assert.doesNotMatch(body, /await journal/);
  assert.match(source, /CREATE TABLE IF NOT EXISTS activity_journal/);
});
