"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { parseXlsx } from "@/lib/xlsx";
import { getSessionUser, requireUser } from "@/lib/guard";
import {
  ADMIN_ROLES,
  ROLES,
  canEditOrDelete,
  canManageSchedule,
  canResetData,
  homePath,
  isSuperadmin,
} from "@/lib/roles";
import {
  deleteAllCandidates as purgeCandidates,
  deleteAllVoters as purgeVoters,
  resetVotes as purgeVotes,
} from "@/lib/maintenance.js";
import { enter, leave, vote } from "@/lib/booth.js";
import { update as updateSchedule, toggle as toggleSchedule } from "@/lib/jadwal.js";
import { rateLimit, resetLimit } from "@/lib/rateLimit";

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "unknown").trim();
}

export async function loginAction(prev, formData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Email/NIM dan password wajib diisi." };

  // Brute-force guard: per IP and per account. Messages stay generic so the
  // form never reveals whether an account exists.
  const ip = await clientIp();
  // Batas per-IP sengaja longgar: banyak mahasiswa berada di satu IP (NAT kampus).
  // Batas ketat ada di level akun (mencegah brute force satu akun).
  const perIp = rateLimit(`login:ip:${ip}`, { limit: Number(process.env.LOGIN_LIMIT_PER_IP ?? 200), windowMs: 15 * 60_000 });
  const perAccount = rateLimit(`login:acct:${email}`, { limit: Number(process.env.LOGIN_LIMIT_PER_ACCOUNT ?? 8), windowMs: 5 * 60_000 });
  if (!perIp.ok || !perAccount.ok) {
    const wait = Math.max(perIp.retryAfter, perAccount.retryAfter);
    return { error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.ceil(wait / 60)} menit.` };
  }
  try {
    await signIn("credentials", { email, password, redirect: false });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Periksa kembali email/NIM dan password Anda." };
    throw e;
  }
  const user = await prisma.user.findFirst({ where: { OR: [{ email }, { nim: email }] } });
  resetLimit(`login:acct:${email}`);
  // Pemilih masuk antrean saat /milih dibuka (lihat lib/booth.js enter).
  if (user?.role === "VOTER") await leave(user.id, { promote: false });
  redirect(homePath(user));
}

export async function logoutAction() {
  const user = await getSessionUser();
  if (user) await leave(user.id);
  await signOut({ redirectTo: "/" });
}

// Timer bilik habis: satu panggilan melepas slot, mencabut sesi, memajukan antrean.
export async function voteTimeoutAction() {
  const user = await getSessionUser();
  if (user) await leave(user.id, { revoke: true });
  await signOut({ redirectTo: "/waktu-habis" });
}

export async function castVoteAction(candidateId) {
  const user = await getSessionUser();
  if (!user) return { error: "Sesi berakhir. Silakan masuk ulang." };
  const result = await vote(user, candidateId);
  if (result.error) return { error: result.error };
  // Sesi sengaja dibiarkan hidup 1 menit (lihat lib/session.js) lalu logout otomatis.
  redirect("/selesai");
}

/* ---------- admin ---------- */

export async function saveCandidate(formData) {
  const me = await requireUser(ADMIN_ROLES);
  const id = Number(formData.get("id") || 0);
  if (id && !canEditOrDelete(me)) return { error: "Anda tidak memiliki izin untuk mengedit kandidat." };
  const data = {
    electionNumber: Number(formData.get("electionNumber")),
    leaderName: String(formData.get("leaderName") ?? "").trim(),
    viceName: String(formData.get("viceName") ?? "").trim(),
    vision: String(formData.get("vision") ?? "").trim(),
    mission: String(formData.get("mission") ?? "").trim(),
    instagram: String(formData.get("instagram") ?? "").trim() || null,
    photoUrl: String(formData.get("photoUrl") ?? "").trim() || null,
    cvUrl: String(formData.get("cvUrl") ?? "").trim() || null,
    viceCvUrl: String(formData.get("viceCvUrl") ?? "").trim() || null,
  };
  if (!data.leaderName || !data.viceName || !Number.isInteger(data.electionNumber) || data.electionNumber < 1) {
    return { error: "Nomor urut, nama ketua, dan wakil wajib diisi." };
  }
  try {
    if (id) await prisma.candidate.update({ where: { id }, data });
    else await prisma.candidate.create({ data });
  } catch (e) {
    return { error: e.code === "P2002" ? "Nomor urut sudah dipakai paslon lain." : "Gagal menyimpan data paslon." };
  }
  revalidatePath("/dashboard/kandidat");
  return { ok: id ? "Data paslon diperbarui." : "Paslon ditambahkan." };
}

export async function deleteCandidate(formData) {
  const me = await requireUser(ADMIN_ROLES);
  if (!canEditOrDelete(me)) return { error: "Anda tidak memiliki izin untuk menghapus kandidat." };
  const id = Number(formData.get("id"));
  // Ballots have no user link, so they are not deleted with the candidate — refuse instead of losing votes.
  if (await prisma.vote.count({ where: { candidateId: id } })) return { error: "Paslon sudah punya suara, tidak bisa dihapus." };
  await prisma.candidate.delete({ where: { id } });
  revalidatePath("/dashboard/kandidat");
}

export async function saveUser(formData) {
  const me = await requireUser(ADMIN_ROLES);
  const id = Number(formData.get("id") || 0);
  const rawRole = String(formData.get("role") ?? ROLES.VOTER);
  const role = [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.VOTER].includes(rawRole) ? rawRole : ROLES.VOTER;
  if (!isSuperadmin(me)) {
    if (id) return { error: "Anda tidak memiliki izin untuk mengedit data." };
    if (role !== ROLES.VOTER) return { error: "Anda tidak memiliki izin untuk mengelola akun admin." };
  }
  const password = String(formData.get("password") ?? "");
  const data = {
    name: String(formData.get("name") ?? "").trim(),
    nim: String(formData.get("nim") ?? "").trim() || null,
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    role,
  };
  if (!data.name || !data.email) return { error: "Nama dan email wajib diisi." };
  if ((!id || password) && password.length < 8) return { error: "Password minimal 8 karakter." };
  if (id) {
    const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
    if (!target) return { error: "Akun tidak ditemukan." };
    if (target.role === ROLES.SUPERADMIN && role !== ROLES.SUPERADMIN) {
      if (id === me.id) return { error: "Tidak bisa menurunkan role akun sendiri." };
      const superCount = await prisma.user.count({ where: { role: ROLES.SUPERADMIN } });
      if (superCount <= 1) return { error: "Minimal harus ada satu Superadmin." };
    }
  }
  if (password) data.passwordHash = await hashPassword(password);
  try {
    if (id) await prisma.user.update({ where: { id }, data });
    else await prisma.user.create({ data });
  } catch (e) {
    return { error: e.code === "P2002" ? "Email atau NIM sudah dipakai." : "Gagal menyimpan data." };
  }
  revalidatePath("/dashboard/pemilih");
  revalidatePath("/dashboard/admin");
  return { ok: "Data tersimpan." };
}

export async function deleteUser(formData) {
  const me = await requireUser(ADMIN_ROLES);
  if (!canEditOrDelete(me)) return { error: "Anda tidak memiliki izin untuk menghapus data." };
  const id = Number(formData.get("id"));
  if (id === me.id) return { error: "Tidak bisa menghapus akun sendiri." };
  const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (target?.role === ROLES.SUPERADMIN) {
    const superCount = await prisma.user.count({ where: { role: ROLES.SUPERADMIN } });
    if (superCount <= 1) return { error: "Minimal harus ada satu Superadmin." };
  }
  await prisma.user.delete({ where: { id } });
  revalidatePath("/dashboard/pemilih");
  revalidatePath("/dashboard/admin");
}

export async function importVotersCsv(formData) {
  await requireUser(ADMIN_ROLES);
  const file = formData.get("file");
  if (!file || typeof file === "string") return { error: "File CSV/XLSX tidak ditemukan." };
  const buf = Buffer.from(await file.arrayBuffer());
  let rows;
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    try { rows = parseXlsx(buf); } catch (e) { return { error: "Gagal membaca XLSX: " + e.message }; }
  } else {
    const text = buf.toString("utf8").replace(/^\uFEFF/, "");
    rows = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));
  }
  if (!rows.length) return { error: "File kosong." };
  const header = (rows[0] || []).map((c) => String(c).toLowerCase()).join(" ");
  const body = header.includes("nama") || header.includes("name") || header.includes("nim") ? rows.slice(1) : rows;
  const created = [];
  for (const row of body) {
    const cells = Array.isArray(row) ? row : String(row).split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const [nim, name, email, password] = cells.map((c) => String(c ?? "").trim());
    if (!nim || !name || !email || !password) continue;
    created.push({ nim, name, email: email.toLowerCase(), passwordHash: await hashPassword(password) });
  }
  if (!created.length) return { error: "Tidak ada baris valid. Format: NIM,Nama,Email,Password" };
  let imported = 0, skipped = 0, skippedNims = [];
  for (const row of created) {
    try { await prisma.user.create({ data: row }); imported += 1; }
    catch { skipped += 1; skippedNims.push(row.nim); } // NIM/email sudah dipakai
  }
  revalidatePath("/dashboard/pemilih");
  const detail = skippedNims.length ? ` Dilewati: ${skippedNims.slice(0, 5).join(", ")}${skippedNims.length > 5 ? "..." : ""}.` : "";
  return { ok: `${imported} pemilih diimpor, ${skipped} dilewati (duplikat).${detail}` };
}

export async function saveSchedule(formData) {
  const me = await requireUser(ADMIN_ROLES);
  if (!canManageSchedule(me)) return { error: "Hanya Superadmin yang dapat mengubah jadwal." };
  const result = await updateSchedule(formData);
  if (result.error) return result;
  revalidatePath("/dashboard/jadwal");
  revalidatePath("/milih");
  return result;
}

export async function toggleVoting() {
  const me = await requireUser(ADMIN_ROLES);
  if (!canManageSchedule(me)) return { error: "Hanya Superadmin yang dapat mengubah status pemungutan suara." };
  const result = await toggleSchedule();
  revalidatePath("/dashboard/jadwal");
  revalidatePath("/milih");
  revalidatePath("/hasil");
  return result;
}

export async function resetVotesAction() {
  const me = await requireUser(ADMIN_ROLES);
  if (!canResetData(me)) return { error: "Hanya Superadmin yang dapat mereset suara." };
  const result = await purgeVotes();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/kandidat");
  revalidatePath("/dashboard/pemilih");
  revalidatePath("/milih");
  revalidatePath("/hasil");
  revalidatePath("/selesai");
  return result;
}

export async function deleteAllVotersAction() {
  const me = await requireUser(ADMIN_ROLES);
  if (!canResetData(me)) return { error: "Hanya Superadmin yang dapat menghapus semua data pemilih." };
  const result = await purgeVoters();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/pemilih");
  return result;
}

export async function deleteAllCandidatesAction() {
  const me = await requireUser(ADMIN_ROLES);
  if (!canResetData(me)) return { error: "Hanya Superadmin yang dapat menghapus semua data kandidat." };
  const result = await purgeCandidates();
  if (result.error) return result;
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/kandidat");
  revalidatePath("/milih");
  revalidatePath("/hasil");
  return result;
}
