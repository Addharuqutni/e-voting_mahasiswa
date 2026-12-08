// Aturan role dan hak akses panel admin. Tidak ada import Next.js supaya bisa
// diuji langsung dengan Node test runner.

export const ROLES = {
  SUPERADMIN: "SUPERADMIN",
  ADMIN: "ADMIN",
  VOTER: "VOTER",
};

export const ADMIN_ROLES = [ROLES.SUPERADMIN, ROLES.ADMIN];

const extractRole = (userOrRole) => (typeof userOrRole === "string" ? userOrRole : userOrRole?.role ?? "");

export function isSuperadmin(userOrRole) {
  return extractRole(userOrRole) === ROLES.SUPERADMIN;
}

export function isAdminPanelRole(userOrRole) {
  const role = extractRole(userOrRole);
  return role === ROLES.SUPERADMIN || role === ROLES.ADMIN;
}

export function hasRole(userOrRole, allowed) {
  if (!allowed) return true;
  const role = extractRole(userOrRole);
  return Array.isArray(allowed) ? allowed.includes(role) : role === allowed;
}

export function homePath(userOrRole) {
  return isAdminPanelRole(userOrRole) ? "/dashboard" : "/milih";
}

export function roleLabel(userOrRole) {
  const role = extractRole(userOrRole);
  if (role === ROLES.SUPERADMIN) return "Superadmin";
  if (role === ROLES.ADMIN) return "Admin";
  return "Pemilih";
}

// Hak akses spesifik:
// - SUPERADMIN: akses penuh ke seluruh halaman dan tindakan.
// - ADMIN: Dashboard, Kandidat, Pemilih (tanpa tindakan edit & hapus).
export function canEditOrDelete(userOrRole) {
  return isSuperadmin(userOrRole);
}

export function canManageAdmins(userOrRole) {
  return isSuperadmin(userOrRole);
}

export function canManageSchedule(userOrRole) {
  return isSuperadmin(userOrRole);
}

export function canResetData(userOrRole) {
  return isSuperadmin(userOrRole);
}
