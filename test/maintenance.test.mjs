import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteAllCandidates, deleteAllVoters, resetVotes } from "../lib/maintenance.js";

test("resetVotes deletes all votes and resets voter flags atomically", async () => {
  const calls = [];
  const db = {
    vote: {
      deleteMany: () => {
        calls.push("vote.deleteMany");
        return Promise.resolve({ count: 5 });
      },
    },
    user: {
      updateMany: (arg) => {
        calls.push(["user.updateMany", arg]);
        return Promise.resolve({ count: 12 });
      },
    },
    $transaction: (ops) => Promise.all(ops),
  };

  const res = await resetVotes(db);
  assert.match(res.ok, /5 suara dihapus/);
  assert.match(res.ok, /12 status pemilih dikembalikan/);
  assert.equal(calls[0], "vote.deleteMany");
  assert.deepEqual(calls[1][1], {
    where: { role: "VOTER" },
    data: {
      hasVoted: false,
      votedAt: null,
      queueJoinedAt: null,
      voteAdmittedAt: null,
      voteDeadline: null,
    },
  });
});

test("deleteAllVoters only deletes VOTER accounts", async () => {
  let receivedWhere;
  const db = {
    user: {
      deleteMany: async ({ where }) => {
        receivedWhere = where;
        return { count: 42 };
      },
    },
  };

  const res = await deleteAllVoters(db);
  assert.deepEqual(receivedWhere, { role: "VOTER" });
  assert.equal(res.ok, "42 data pemilih berhasil dihapus.");

  const empty = await deleteAllVoters({ user: { deleteMany: async () => ({ count: 0 }) } });
  assert.equal(empty.ok, "Tidak ada data pemilih untuk dihapus.");
});

test("deleteAllCandidates refuses while votes exist and succeeds after reset", async () => {
  let deleted = false;
  const blockedDb = {
    vote: { count: async () => 3 },
    candidate: { deleteMany: async () => { deleted = true; return { count: 2 }; } },
  };
  const refused = await deleteAllCandidates(blockedDb);
  assert.equal(deleted, false);
  assert.match(refused.error, /3 suara tercatat/);

  const clearDb = {
    vote: { count: async () => 0 },
    candidate: { deleteMany: async () => { deleted = true; return { count: 3 }; } },
  };
  const ok = await deleteAllCandidates(clearDb);
  assert.equal(deleted, true);
  assert.equal(ok.ok, "3 data kandidat berhasil dihapus.");
});
