// Operasi pemeliharaan data berisiko tinggi (khusus Superadmin).
// Tidak ada import Next.js supaya bisa diuji terisolasi dengan Node test runner.
import { prisma } from "./db.js";
import { ROLES } from "./roles.js";

export async function resetVotes(db = prisma) {
  const [deletedVotes, updatedVoters] = await db.$transaction([
    db.vote.deleteMany(),
    db.user.updateMany({
      where: { role: ROLES.VOTER },
      data: {
        hasVoted: false,
        votedAt: null,
        queueJoinedAt: null,
        voteAdmittedAt: null,
        voteDeadline: null,
      },
    }),
  ]);
  return {
    ok: `Suara berhasil direset (${deletedVotes.count} suara dihapus, ${updatedVoters.count} status pemilih dikembalikan).`,
  };
}

export async function deleteAllVoters(db = prisma) {
  const { count } = await db.user.deleteMany({ where: { role: ROLES.VOTER } });
  if (count === 0) return { ok: "Tidak ada data pemilih untuk dihapus." };
  return { ok: `${count} data pemilih berhasil dihapus.` };
}

export async function deleteAllCandidates(db = prisma) {
  const voteCount = await db.vote.count();
  if (voteCount > 0) {
    return {
      error: `Masih ada ${voteCount} suara tercatat. Lakukan reset suara terlebih dahulu sebelum menghapus semua kandidat.`,
    };
  }
  const { count } = await db.candidate.deleteMany();
  if (count === 0) return { ok: "Tidak ada data kandidat untuk dihapus." };
  return { ok: `${count} data kandidat berhasil dihapus.` };
}
