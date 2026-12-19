import AppShell from "@/components/layout/app-shell";
import TopBar from "@/components/layout/top-bar";
import { useAuth } from "@/hooks/use-auth";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import UserManagement from "@/components/users/user-management";
import EmailTemplates from "@/components/settings/email-templates";

export default function Settings() {
  const { user } = useAuth();
  // Admin, CEO and COO only (the server and the database enforce this as well)
  const allowed = user?.role === "admin" || user?.role === "ceo" || user?.role === "coo";

  if (!allowed) {
    return (
      <AppShell>
        <TopBar title="Settings" />
        <div className="bg-slate-50 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center">
            <h1 className="text-3xl font-bold text-destructive">Access Denied</h1>
            <p className="mb-4 text-muted-foreground">Only administrators, CEOs, and COOs can access system settings.</p>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <TopBar title="System Settings" />
      <div className="bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-slate-900">System Settings</h1>
          <p className="mt-1 text-sm text-slate-500">Manage your team and the wording of the emails HireOS sends</p>
        </div>
        <Tabs defaultValue="users" className="space-y-6">
          <TabsList>
            <TabsTrigger value="users">Team</TabsTrigger>
            <TabsTrigger value="emails">Email Templates</TabsTrigger>
          </TabsList>
          <TabsContent value="users"><UserManagement /></TabsContent>
          <TabsContent value="emails"><EmailTemplates /></TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
