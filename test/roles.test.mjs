import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ADMIN_ROLES,
  ROLES,
  canEditOrDelete,
  canManageAdmins,
  canManageSchedule,
  canResetData,
  hasRole,
  homePath,
  isAdminPanelRole,
  isSuperadmin,
  roleLabel,
} from "../lib/roles.js";

test("role classification: SUPERADMIN, ADMIN, VOTER", () => {
  assert.equal(isSuperadmin({ role: "SUPERADMIN" }), true);
  assert.equal(isSuperadmin({ role: "ADMIN" }), false);
  assert.equal(isSuperadmin({ role: "VOTER" }), false);

  assert.equal(isAdminPanelRole({ role: "SUPERADMIN" }), true);
  assert.equal(isAdminPanelRole({ role: "ADMIN" }), true);
  assert.equal(isAdminPanelRole({ role: "VOTER" }), false);
  assert.equal(isAdminPanelRole(null), false);
});

test("hasRole supports single role or array of roles", () => {
  assert.equal(hasRole({ role: "SUPERADMIN" }, ADMIN_ROLES), true);
  assert.equal(hasRole({ role: "ADMIN" }, ADMIN_ROLES), true);
  assert.equal(hasRole({ role: "VOTER" }, ADMIN_ROLES), false);
  assert.equal(hasRole({ role: "SUPERADMIN" }, ROLES.SUPERADMIN), true);
  assert.equal(hasRole({ role: "ADMIN" }, ROLES.SUPERADMIN), false);
  assert.equal(hasRole({ role: "VOTER" }, ROLES.VOTER), true);
});

test("permissions: SUPERADMIN can do all; ADMIN has no edit/delete, admin mgmt, or schedule", () => {
  const superadmin = { role: ROLES.SUPERADMIN };
  const admin = { role: ROLES.ADMIN };
  const voter = { role: ROLES.VOTER };

  assert.equal(canEditOrDelete(superadmin), true);
  assert.equal(canManageAdmins(superadmin), true);
  assert.equal(canManageSchedule(superadmin), true);
  assert.equal(canResetData(superadmin), true);

  assert.equal(canEditOrDelete(admin), false);
  assert.equal(canManageAdmins(admin), false);
  assert.equal(canManageSchedule(admin), false);
  assert.equal(canResetData(admin), false);

  assert.equal(canEditOrDelete(voter), false);
  assert.equal(canManageAdmins(voter), false);
  assert.equal(canManageSchedule(voter), false);
  assert.equal(canResetData(voter), false);
});

test("homePath and roleLabel", () => {
  assert.equal(homePath({ role: ROLES.SUPERADMIN }), "/dashboard");
  assert.equal(homePath({ role: ROLES.ADMIN }), "/dashboard");
  assert.equal(homePath({ role: ROLES.VOTER }), "/milih");

  assert.equal(roleLabel({ role: ROLES.SUPERADMIN }), "Superadmin");
  assert.equal(roleLabel({ role: ROLES.ADMIN }), "Admin");
  assert.equal(roleLabel({ role: ROLES.VOTER }), "Pemilih");
});
