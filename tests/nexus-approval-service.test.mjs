import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createNexusApprovalRequest, readNexusApprovalRequest, voteNexusApproval } from "../src/belybuz/nexus-approval-service.js";

const tenant = (user_id, permissions = ["nexus:execute", "nexus:approve"]) => ({
  organization_id: "org-approval", user_id, role: "OWNER", permissions
});

function fakeDb() {
  const requests = new Map();
  const votes = [];
  const events = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.includes("FROM supra_approval_votes")) {
            const vote = votes.find((v) => v.request_id === this.values[0] && v.approver_user_id === this.values[1]);
            return vote ? { id: vote.id } : null;
          }
          if (this.sql.includes("FROM supra_approval_requests")) {
            const row = requests.get(this.values[0]);
            if (!row || row.tenant_id !== this.values[1]) return null;
            const { payload_json, ...safe } = row;
            return { ...safe };
          }
          return null;
        },
        async all() {
          return { results: votes.filter((v) => v.request_id === this.values[0]).map(({ request_id, ...v }) => v) };
        }
      };
    },
    async batch(statements) {
      const [insertRequest, insertEvent] = statements;
      if (insertRequest.sql.includes("INSERT INTO supra_approval_requests")) {
        const v = insertRequest.values;
        requests.set(v[0], {
          id:v[0], requester_user_id:v[1], tenant_id:v[2], action:v[3], resource_id:v[4],
          payload_hash:v[5], payload_json:v[6], amount_cents:v[7], currency:v[8],
          reason:v[9], risk:v[10], required_approvals:v[11], status:"PENDING",
          expires_at:v[12], created_at:v[13]
        });
        events.push({ id:insertEvent.values[0], request_id:insertEvent.values[1], event_type:"REQUESTED" });
        return [{ success:true, meta:{changes:1} }, { success:true, meta:{changes:1} }];
      }
      const [vote, update, event] = statements;
      const v = vote.values;
      const row = requests.get(v[6]);
      if (!row || row.tenant_id !== v[7] || row.status !== "PENDING" ||
          Date.parse(row.expires_at) <= Date.parse(v[8]) || row.requester_user_id === v[9] ||
          votes.some((x) => x.request_id === row.id && x.approver_user_id === v[10])) {
        const u = update.values;
        const voteIdGuarded = update.sql.includes("AND EXISTS") &&
          update.sql.includes("id = ?") && u.includes(v[0]);
        if (row && u[0] === "REJECT" && !voteIdGuarded) row.status = "REJECTED";
        return [
          { success:true, meta:{changes:0} },
          { success:true, meta:{changes:voteIdGuarded ? 0 : 1} },
          { success:true, meta:{changes:0} }
        ];
      }
      votes.push({ id:v[0], request_id:row.id, approver_user_id:v[1], approver_role:v[2], decision:v[3], reason:v[4], created_at:v[5] });
      const u=update.values;
      if (u[0] === "REJECT") row.status="REJECTED";
      else if (votes.filter((x)=>x.request_id===row.id && x.decision==="APPROVE").length >= row.required_approvals) {
        row.status="APPROVED"; row.approved_at=u[2];
      }
      events.push({ id:event.values[0], request_id:row.id, event_type:"VOTE_RECORDED" });
      return [{ success:true, meta:{changes:1} }, { success:true, meta:{changes:1} }, { success:true, meta:{changes:1} }];
    }
  };
  return { db, requests, votes, events };
}

test("approval request stores a canonical payload hash and append-only request event", async () => {
  const { db, requests, events } = fakeDb();
  const result = await createNexusApprovalRequest(db, tenant("requester"), {
    action:"REFUND", resource_id:"mission-1", payload:{ amount:120, currency:"EUR" },
    amount_cents:12000, currency:"EUR", reason:"Customer refund request",
    risk:"HIGH", required_approvals:2
  }, Date.now());
  assert.equal(result.ok,true);
  assert.equal(requests.get(result.request.id).status,"PENDING");
  assert.equal(requests.get(result.request.id).payload_hash.length,64);
  assert.equal(events[0].event_type,"REQUESTED");
});

test("approval requires a distinct OWNER and reaches approved only after the required vote", async () => {
  const { db, requests } = fakeDb();
  const created=await createNexusApprovalRequest(db,tenant("maker"),{
    action:"REFUND",resource_id:"mission-2",payload:{amount:50},amount_cents:5000,currency:"EUR",
    reason:"Refund following service issue",risk:"HIGH",required_approvals:2
  });
  const self=await voteNexusApproval(db,tenant("maker"),created.request.id,{decision:"APPROVE",reason:"I approve this"});
  assert.equal(self.code,"SELF_APPROVAL_FORBIDDEN");
  const first=await voteNexusApproval(db,tenant("approver-a"),created.request.id,{decision:"APPROVE",reason:"Evidence checked"});
  assert.equal(first.ok,true);
  assert.equal(first.request.status,"PENDING");
  const second=await voteNexusApproval(db,tenant("approver-b"),created.request.id,{decision:"APPROVE",reason:"Second review completed"});
  assert.equal(second.request.status,"APPROVED");
  assert.equal(requests.get(created.request.id).status,"APPROVED");
});

test("approval rejects duplicate approvers, cross-tenant access, invalid decisions and non-owner approvers", async () => {
  const { db }=fakeDb();
  const created=await createNexusApprovalRequest(db,tenant("maker"),{
    action:"CONTRACT",resource_id:"contract-1",payload:{version:2},reason:"Contract amendment approval",
    risk:"CRITICAL",required_approvals:2
  });
  const noPermission=await voteNexusApproval(db,{...tenant("x"),role:"MANAGER"},created.request.id,{decision:"APPROVE",reason:"Reviewed"});
  assert.equal(noPermission.code,"INDEPENDENT_APPROVER_CONTEXT_REQUIRED");
  const otherTenant=await voteNexusApproval(db,{...tenant("x"),organization_id:"org-other"},created.request.id,{decision:"APPROVE",reason:"Reviewed"});
  assert.equal(otherTenant.ok,false);
  const bad=await voteNexusApproval(db,tenant("approver"),created.request.id,{decision:"EXECUTE",reason:"Reviewed"});
  assert.equal(bad.ok,false);
  const first=await voteNexusApproval(db,tenant("approver"),created.request.id,{decision:"APPROVE",reason:"Reviewed"});
  assert.equal(first.request.status,"PENDING");
  const duplicate=await voteNexusApproval(db,tenant("approver"),created.request.id,{decision:"APPROVE",reason:"Reviewed again"});
  assert.equal(duplicate.code,"APPROVAL_VOTE_ALREADY_RECORDED");
});

test("approval request rejects unexpected fields, malformed amounts and oversized payloads", async () => {
  const { db }=fakeDb();
  const base={action:"REPORT",resource_id:"mission-3",payload:{ok:true},reason:"Scenario report request",
    risk:"LOW",required_approvals:1};
  assert.equal((await createNexusApprovalRequest(db,tenant("maker"),{...base,execute:true})).code,"INVALID_APPROVAL_REQUEST_SCHEMA");
  assert.equal((await createNexusApprovalRequest(db,tenant("maker"),{...base,amount_cents:-1,currency:"EUR"})).code,"INVALID_APPROVAL_AMOUNT");
  assert.equal((await createNexusApprovalRequest(db,tenant("maker"),{...base,payload:{text:"x".repeat(3000)}})).code,"APPROVAL_PAYLOAD_TOO_LARGE");
});


test("sensitive finance, refund, contract and high-risk requests require two independent approvals", async () => {
  const { db } = fakeDb();
  const base = { resource_id:"resource-guard", payload:{version:1}, reason:"Sensitive operation review", risk:"LOW", required_approvals:1 };
  for (const action of ["REFUND", "CONTRACT", "LEGAL", "FINANCE", "MONEY_MOVEMENT"]) {
    const result = await createNexusApprovalRequest(db, tenant("maker"), { ...base, action });
    assert.equal(result.code, "TWO_PERSON_APPROVAL_REQUIRED");
  }
  const high = await createNexusApprovalRequest(db, tenant("maker"), { ...base, action:"REPORT", risk:"HIGH" });
  assert.equal(high.code, "TWO_PERSON_APPROVAL_REQUIRED");
});


test("approval requests reject personal data and credential-like payload content", async () => {
  const { db } = fakeDb();
  const base = { action:"REPORT", resource_id:"report-1", reason:"Prepare a compliance report", risk:"LOW", required_approvals:1 };
  const email = await createNexusApprovalRequest(db, tenant("maker"), { ...base, payload:{ contact:"alice@gmail.com" } });
  assert.equal(email.code, "SENSITIVE_APPROVAL_PAYLOAD_NOT_ALLOWED");
  const phone = await createNexusApprovalRequest(db, tenant("maker"), { ...base, payload:{ contact:"+33 6 12 34 56 78" } });
  assert.equal(phone.code, "SENSITIVE_APPROVAL_PAYLOAD_NOT_ALLOWED");
  const reason = await createNexusApprovalRequest(db, tenant("maker"), { ...base, reason:"Send report to alice@gmail.com", payload:{ safe:true } });
  assert.equal(reason.code, "SENSITIVE_APPROVAL_REASON_NOT_ALLOWED");
});


test("a raced duplicate REJECT vote cannot change request status without its own durable vote and event", async () => {
  const { db, requests, votes } = fakeDb();
  const created = await createNexusApprovalRequest(db, tenant("maker"), {
    action:"FINANCE", resource_id:"finance-race", payload:{version:1},
    reason:"Review financial operation", risk:"LOW", required_approvals:2
  });
  const requestId = created.request.id;
  const row = requests.get(requestId);
  const priorVote = {
    id:"existing-vote", request_id:requestId, approver_user_id:"approver",
    approver_role:"OWNER", decision:"APPROVE", reason:"Prior vote",
    created_at:new Date().toISOString()
  };
  votes.push(priorVote);

  const prepare = db.prepare.bind(db);
  db.prepare = (sql) => {
    const statement = prepare(sql);
    if (sql.startsWith("SELECT id FROM supra_approval_votes")) {
      statement.first = async () => null;
    }
    return statement;
  };

  const result = await voteNexusApproval(db, tenant("approver"), requestId, {
    decision:"REJECT", reason:"Reject after concurrent vote"
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "APPROVAL_VOTE_NOT_RECORDED");
  assert.equal(row.status, "PENDING");
  assert.equal(votes.length, 1);
});
