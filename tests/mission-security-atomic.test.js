import test from "node:test";
import assert from "node:assert/strict";
import { consumeMissionSecurityCode } from "../src/index.js";

function mockDb(changes=[1,1]) {
  const calls=[];
  const DB={
    calls,
    prepare(sql) {
      return {
        sql,
        values:[],
        bind(...values) { this.values=values; return this; }
      };
    },
    async batch(statements) {
      calls.push(...statements.map(x=>({sql:x.sql,values:x.values})));
      return statements.map((_,i)=>({meta:{changes:changes[i]??0}}));
    }
  };
  return DB;
}

test("arrival code atomically advances mission and security state",async()=>{
  const DB=mockDb([1,1]);
  assert.equal(await consumeMissionSecurityCode({DB},"security-1","ARRIVAL","hash-1"),true);
  assert.equal(DB.calls.length,2);
  assert.match(DB.calls[0].sql,/UPDATE missions SET status='in_progress'/);
  assert.match(DB.calls[0].sql,/arrival_code_hash=\?/);
  assert.match(DB.calls[0].sql,/status IN \('confirmed','accepted','in_progress'\)/);
  assert.match(DB.calls[1].sql,/UPDATE mission_security SET arrival_used_at=CURRENT_TIMESTAMP/);
  assert.match(DB.calls[1].sql,/arrival_used_at IS NULL/);
  assert.match(DB.calls[1].sql,/m\.client_id=mission_security\.client_id/);
  assert.deepEqual(DB.calls[0].values,["security-1","hash-1"]);
  assert.deepEqual(DB.calls[1].values,["security-1","hash-1"]);
});

test("end code atomically completes mission and security state",async()=>{
  const DB=mockDb([1,1]);
  assert.equal(await consumeMissionSecurityCode({DB},"security-2","END","hash-2"),true);
  assert.equal(DB.calls.length,2);
  assert.match(DB.calls[0].sql,/UPDATE missions SET status='completed'/);
  assert.match(DB.calls[0].sql,/status='in_progress'/);
  assert.match(DB.calls[0].sql,/current_mission\.client_id=ms\.client_id/);
  assert.match(DB.calls[0].sql,/current_mission\.intervenant_id=ms\.intervenant_id/);
  assert.match(DB.calls[1].sql,/UPDATE mission_security SET end_used_at=CURRENT_TIMESTAMP/);
  assert.match(DB.calls[1].sql,/end_used_at IS NULL/);
  assert.match(DB.calls[1].sql,/m\.status='completed'/);
});

test("a concurrent replay or stale mission state fails closed unless both writes change one row",async()=>{
  const DB=mockDb([0,0]);
  assert.equal(await consumeMissionSecurityCode({DB},"security-1","ARRIVAL","hash-1"),false);
  const partial=mockDb([1,0]);
  assert.equal(await consumeMissionSecurityCode({DB:partial},"security-1","END","hash-1"),false);
});

test("invalid purpose, missing database or missing batch fail closed",async()=>{
  const DB=mockDb([1,1]);
  assert.equal(await consumeMissionSecurityCode({DB},"security-1","OTHER","hash-1"),false);
  assert.equal(await consumeMissionSecurityCode({},"security-1","ARRIVAL","hash-1"),false);
  assert.equal(await consumeMissionSecurityCode({DB:{prepare:DB.prepare}},"security-1","ARRIVAL","hash-1"),false);
  assert.equal(DB.calls.length,0);
});
