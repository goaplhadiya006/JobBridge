import Settings from "@/pages/dashboard/Settings";
import { AdminPageFrame, PageHeader } from "@/components/AdminBits";

export default function AdminSettings() {
  return (
    <AdminPageFrame pageName="settings"><div className="admin-settings-page">
      <PageHeader title="Settings" subtitle="Manage your administrator profile and account security." />
      <Settings authStyle />
    </div></AdminPageFrame>
  );
}
