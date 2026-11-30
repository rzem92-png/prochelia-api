import test from "node:test";
import assert from "node:assert/strict";
import { financeQueryRows, financeReadErrorResponse } from "../src/finance-read-integrity.js";

function mockDb(result, error = null) {
  let captured = null;
  return {
    get captured(){return captured;},
    prepare(sql){
      captured={sql,params:[]};
      return {
        bind(...params){captured.params=params;return this;},
        async all(){if(error)throw error;return result;}
      };
    }
  };
}

test("finance read returns rows only from a successful structured D1 result", async()=>{
  const db=mockDb({success:true,results:[{id:"row1"}]});
  assert.deepEqual(await financeQueryRows(db,"SELECT * FROM finance_rows WHERE user_id=?",["u1"],"ledger"),[{id:"row1"}]);
  assert.deepEqual(db.captured.params,["u1"]);
});

test("finance read rejects query exceptions and unsuccessful/malformed D1 results",async()=>{
  await assert.rejects(financeQueryRows(mockDb(null,new Error("table missing")),"SELECT *"),/FINANCE_DATA_UNAVAILABLE/);
  await assert.rejects(financeQueryRows(mockDb({success:false,results:[]}),"SELECT *"),/FINANCE_DATA_UNAVAILABLE/);
  await assert.rejects(financeQueryRows(mockDb({success:true}),"SELECT *"),/FINANCE_DATA_UNAVAILABLE/);
  await assert.rejects(financeQueryRows({},"SELECT *"),/FINANCE_DATA_UNAVAILABLE/);
});

test("finance read allows exactly 5000 records but fails closed on the sentinel row",async()=>{
  const exact=Array.from({length:5000},(_,i)=>({id:String(i)}));
  assert.equal((await financeQueryRows(mockDb({success:true,results:exact}),"SELECT * LIMIT 5001")).length,5000);
  const overflow=Array.from({length:5001},(_,i)=>({id:String(i)}));
  await assert.rejects(financeQueryRows(mockDb({success:true,results:overflow}),"SELECT * LIMIT 5001"),/FINANCE_DATA_INCOMPLETE/);
});

test("finance read failure response distinguishes unavailable from incomplete data without leaking internals",()=>{
  assert.deepEqual(financeReadErrorResponse(new Error("FINANCE_DATA_UNAVAILABLE")),{
    status:503,body:{ok:false,error:"FINANCE_DATA_UNAVAILABLE",message:"Les données financières ne sont pas disponibles en intégralité. Réessayez plus tard."}
  });
  const incomplete=financeReadErrorResponse(new Error("FINANCE_DATA_INCOMPLETE"));
  assert.equal(incomplete.status,503);
  assert.equal(incomplete.body.error,"FINANCE_DATA_INCOMPLETE");
  assert.equal(JSON.stringify(incomplete).includes("SQL"),false);
});
