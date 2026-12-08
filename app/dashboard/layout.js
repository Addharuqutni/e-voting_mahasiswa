import AdminLayout from "@/components/AdminLayout";
import AdminVendorScripts from "@/components/AdminVendorScripts";
import { requireUser } from "@/lib/guard";
import { ADMIN_ROLES } from "@/lib/roles";

export default async function DashboardLayout({ children }) {
  const user = await requireUser(ADMIN_ROLES);
  return (
    <AdminLayout role={user.role}>
      <AdminVendorScripts />
      {children}
    </AdminLayout>
  );
}
