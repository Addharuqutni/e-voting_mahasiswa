import BarChart from "@/components/BarChart";
import ChartLoader from "@/components/ChartLoader";
import DangerAction from "@/components/DangerAction";
import { deleteAllCandidatesAction, deleteAllVotersAction, resetVotesAction } from "@/app/actions";
import { prisma } from "@/lib/db";
import { current } from "@/lib/jadwal.js";
import { pct } from "@/lib/format";
import { requireUser } from "@/lib/guard";
import { ADMIN_ROLES, canResetData } from "@/lib/roles";
import AutoRefresh from "@/components/AutoRefresh";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser(ADMIN_ROLES);
  const canReset = canResetData(user);
  const [totalVoters, votersWhoVoted, candidates, votes, jadwal] = await Promise.all([
    prisma.user.count({ where: { role: "VOTER" } }),
    prisma.user.count({ where: { role: "VOTER", hasVoted: true } }),
    prisma.candidate.findMany({ orderBy: { electionNumber: "asc" } }),
    prisma.vote.groupBy({ by: ["candidateId"], _count: { _all: true } }),
    current(),
  ]);
  const counts = Object.fromEntries(votes.map((v) => [v.candidateId, v._count._all]));
  const chartData = Object.fromEntries(candidates.map((c) => [String(c.electionNumber), counts[c.id] ?? 0]));
  const totalVotes = Object.values(chartData).reduce((a, b) => a + b, 0);
  const turnout = pct(votersWhoVoted, totalVoters);
  const open = jadwal.open;

  return (
    <>
      <AutoRefresh />
      <div className="dash-head">
        <div>
          <h1>Dashboard</h1>
          <p className={`dash-sub${open ? "" : " is-closed"}`}>
            <span className="status-dot" aria-hidden="true" />
            {open ? "Pemungutan suara dibuka" : "Pemungutan suara ditutup"}
            <span className="dash-sub-sep" aria-hidden="true">·</span>
            {jadwal.rangeLabel}
          </p>
        </div>
      </div>

      <div className="dash-stats">
        <div className="stat">
          <span className="stat-icon" aria-hidden="true"><i className="fas fa-users" /></span>
          <div>
            <span className="stat-label">Total pemilih</span>
            <strong className="stat-value">{totalVoters}</strong>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon stat-icon--success" aria-hidden="true"><i className="fas fa-check" /></span>
          <div>
            <span className="stat-label">Sudah memilih</span>
            <strong className="stat-value">{votersWhoVoted}</strong>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon stat-icon--brand" aria-hidden="true"><i className="fas fa-chart-bar" /></span>
          <div className="stat-turnout">
            <span className="stat-label">Partisipasi</span>
            <strong className="stat-value">{turnout}%</strong>
            <div className="stat-track" role="img" aria-label={`Partisipasi ${turnout}% dari ${totalVoters} pemilih`}>
              <span style={{ width: `${turnout}%` }} />
            </div>
          </div>
        </div>
      </div>

      <ChartLoader />
      <section className="dash-card" aria-labelledby="dash-chart-title">
        <div className="dash-card-head">
          <div>
            <h2 id="dash-chart-title">Perolehan suara</h2>
            <p>{totalVotes > 0 ? `Sementara · ${totalVotes} suara masuk` : "Belum ada suara masuk"}</p>
          </div>
        </div>
        {totalVotes > 0 ? <BarChart data={chartData} /> : <p className="dash-empty">Grafik akan muncul setelah pemilih mulai mengirim suara.</p>}
      </section>

      {canReset && (
        <section className="danger-card" aria-labelledby="danger-zone-title">
          <div className="danger-card-head">
            <h2 id="danger-zone-title">Reset &amp; pembersihan data</h2>
            <p>Khusus Superadmin. Tindakan di bawah ini bersifat permanen dan tidak dapat dibatalkan.</p>
          </div>
          <div className="danger-list">
            <div className="danger-item">
              <div className="danger-item-info">
                <strong>Reset suara</strong>
                <p>Menghapus seluruh perolehan suara ({totalVotes} suara) dan mengembalikan status memilih {votersWhoVoted} pemilih agar dapat memilih kembali.</p>
              </div>
              <DangerAction
                action={resetVotesAction}
                label="Reset suara"
                icon="fa-undo"
                title="Reset semua suara?"
                description={`Tindakan ini akan menghapus ${totalVotes} suara tercatat dan mereset status memilih seluruh pemilih (${votersWhoVoted} sudah memilih). Data pemilih dan kandidat tetap tersimpan.`}
                confirmLabel="Ya, reset suara"
                disabled={totalVotes === 0 && votersWhoVoted === 0}
              />
            </div>

            <div className="danger-item">
              <div className="danger-item-info">
                <strong>Hapus semua data kandidat</strong>
                <p>Menghapus seluruh {candidates.length} pasangan calon terdaftar. Reset suara terlebih dahulu jika masih ada suara masuk.</p>
              </div>
              <DangerAction
                action={deleteAllCandidatesAction}
                label="Hapus semua kandidat"
                icon="fa-trash"
                title="Hapus semua data kandidat?"
                description={`Seluruh ${candidates.length} data pasangan calon akan dihapus permanen. Pastikan suara sudah direset terlebih dahulu.`}
                confirmLabel="Ya, hapus semua kandidat"
                disabled={candidates.length === 0}
              />
            </div>

            <div className="danger-item">
              <div className="danger-item-info">
                <strong>Hapus semua data pemilih</strong>
                <p>Menghapus seluruh {totalVoters} akun pemilih tetap (DPT). Akun Admin dan Superadmin tidak akan terhapus.</p>
              </div>
              <DangerAction
                action={deleteAllVotersAction}
                label="Hapus semua pemilih"
                icon="fa-user-times"
                title="Hapus semua data pemilih?"
                description={`Seluruh ${totalVoters} akun pemilih akan dihapus permanen. Akun Admin dan Superadmin tetap aman dan tidak ikut terhapus.`}
                confirmLabel="Ya, hapus semua pemilih"
                disabled={totalVoters === 0}
              />
            </div>
          </div>
        </section>
      )}
    </>
  );
}
