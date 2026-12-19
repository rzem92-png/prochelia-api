import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const expected = { ok:false, error:"PAYMENT_ROUTES_DISABLED", reason:"PSP_E2E_NOT_VERIFIED", write_enabled:false };

test("outermost Worker boundary blocks every payment route before D1 or middleware", async () => {
  let dbCalls = 0;
  const env = { DB:{ prepare(){ dbCalls += 1; throw new Error("D1 must not be touched"); } } };
  const cases = [
    ["GET","/api/payments"],["POST","/api/payments"],
    ["GET","/api/payments/status"],["POST","/api/payments/onboard"],
    ["POST","/api/payments/mission/create"],["POST","/api/payments/mission/finalize"],
    ["POST","/api/payments/payout"],["POST","/api/payments/dispute"],
    ["POST","/api/payments/dispute/resolve"],
    ["OPTIONS","/api/payments/checkout"],["DELETE","/api/payments/refunds/ref_123"],
    ["PATCH","/api/payments/transfers/tr_123"],
    ["POST","/api/payments/webhook/stripe?event=payment_intent.succeeded"]
  ];
  for (const [method,path] of cases) {
    const response=await worker.fetch(new Request("https://api.example.test"+path,{method}),env);
    assert.equal(response.status,503);
    assert.equal(response.headers.get("cache-control"),"no-store");
    const body=await response.json();
    assert.deepEqual({ok:body.ok,error:body.error,reason:body.reason,write_enabled:body.write_enabled},expected);
  }
  assert.equal(dbCalls,0);
});

test("payment route freeze is independent of Origin and database binding", async () => {
  for (const headers of [{},{origin:"https://attacker.example"},{origin:"https://prochelia.pages.dev"}]) {
    const response=await worker.fetch(new Request("https://api.example.test/api/payments/checkout",{method:"POST",headers,body:"{}"}),{});
    assert.equal(response.status,503);
    const body=await response.json();
    assert.equal(body.error,"PAYMENT_ROUTES_DISABLED");
    assert.equal(body.reason,"PSP_E2E_NOT_VERIFIED");
    assert.equal(body.write_enabled,false);
  }
});
