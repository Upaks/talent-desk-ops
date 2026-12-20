import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiJson, setWorkspace } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Building2, ChevronDown, Check, Loader2, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, labelCls } from "@/components/jobs/jobs-ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

interface AccountSwitcherProps {
  currentAccountId?: string;
  onAccountSwitch?: (accountId: string) => void;
}

export default function AccountSwitcher({ currentAccountId, onAccountSwitch }: AccountSwitcherProps) {
  const { toast } = useToast();

  // The sign-in answer already lists every workspace this person belongs to
  const { user } = useAuth();
  const accounts = (user?.memberships ?? []).map((m) => ({ accountId: m.accountId, role: m.role, accountName: m.accountName }));
  const activeAccountId = user?.accountId || currentAccountId || null;
  const isLoading = !user;

  // Switch workspace: the server checks membership; the page then reloads so nothing from the old workspace stays on screen
  const switchMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const r = await apiJson("POST", "/api/auth/workspace", { accountId });
      return { accountId: r.activeAccountId as string, accountName: accounts.find((a) => a.accountId === r.activeAccountId)?.accountName ?? "" };
    },
    onSuccess: (data) => {
      setWorkspace(data.accountId);
      toast({ title: "Workspace switched", description: `Now viewing ${data.accountName}` });
      onAccountSwitch?.(data.accountId);
      window.location.reload();
    },
    onError: (error: Error) => {
      toast({ title: "Error switching workspace", description: error.message, variant: "destructive" });
    },
  });

  // Start another workspace of your own. The new one is empty: candidates, jobs and connections are never shared between workspaces.
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const cleanName = newName.replace(/\s+/g, " ").trim();
  const nameBad = !cleanName || cleanName.length > 100 || /[<>\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(cleanName);
  const createMutation = useMutation({
    mutationFn: async () => {
      // the server already makes the new workspace the active one
      return (await apiJson<{ accountId: string }>("POST", "/api/auth/workspaces", { name: cleanName })).accountId;
    },
    onSuccess: (id) => { setWorkspace(id); toast({ title: "Workspace created", description: `Now viewing ${cleanName}` }); window.location.reload(); },
    onError: (error: Error) => toast({ title: "Could not create the workspace", description: error.message, variant: "destructive" }),
  });

  if (isLoading) return null;

  const currentAccount = accounts.find(acc => acc.accountId === activeAccountId) || accounts[0];
  const owned = accounts.filter((a) => a.role === "admin").length; // a rough guide only; the server enforces the limit of 5

  const formatRole = (role: string) => {
    switch(role) {
      case 'hiringManager': return 'Hiring Manager';
      case 'projectManager': return 'Project Manager';
      case 'coo': return 'COO';
      case 'ceo': return 'CEO';
      case 'director': return 'Director';
      case 'admin': return 'Admin';
      default: return role;
    }
  };

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button 
          variant="ghost" 
          className="lp-focus h-auto w-full justify-between rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-3 py-2 text-left text-[var(--lp-ink)] shadow-none hover:bg-[var(--lp-card)] hover:text-[var(--lp-ink)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[3px] bg-[var(--lp-green-soft)]">
              <Building2 className="h-4 w-4 text-[var(--lp-green)]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{currentAccount?.accountName || "Account"}</p>
              <p className="truncate text-[12px] font-normal text-[var(--lp-muted)]">
                {formatRole(currentAccount?.role || "")}
              </p>
            </div>
          </div>
          <ChevronDown className="h-4 w-4 flex-shrink-0 text-[var(--lp-muted)]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          Switch workspace
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.accountId}
            onClick={() => {
              if (account.accountId !== activeAccountId) {
                switchMutation.mutate(account.accountId);
              }
            }}
            className="cursor-pointer"
            disabled={switchMutation.isPending}
          >
            <div className="flex items-center gap-3 w-full">
              <div className="h-8 w-8 rounded-lg bg-[#ebe7dc] flex items-center justify-center flex-shrink-0">
                <Building2 className="h-4 w-4 text-[#1e4d3b]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{account.accountName}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {formatRole(account.role)}
                </p>
              </div>
              {account.accountId === activeAccountId && (
                <Check className="h-4 w-4 text-[#1e4d3b] flex-shrink-0" />
              )}
              {switchMutation.isPending && switchMutation.variables === account.accountId && (
                <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
              )}
            </div>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer" onSelect={() => { setNewName(""); setCreating(true); }}>
          <Plus aria-hidden className="mr-2 h-4 w-4" />New workspace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={creating} onOpenChange={(o) => { if (!createMutation.isPending) setCreating(o); }}>
      <DialogContent className={dialogCls}>
        <form onSubmit={(e) => { e.preventDefault(); if (!nameBad && !createMutation.isPending) createMutation.mutate(); }}>
          <DialogHeader className={dialogHeaderCls}>
            <DialogTitle className={dialogTitleCls}>New workspace</DialogTitle>
            <DialogDescription className={dialogDescCls}>A separate space for another company or brand, with its own candidates, jobs, emails and connections. You become its Admin. {owned >= 5 ? "You may already be at the limit of 5 workspaces." : ""}</DialogDescription>
          </DialogHeader>
          <div className="px-6 pb-2">
            <label htmlFor="new-ws-name" className={labelCls}>Workspace name</label>
            <input id="new-ws-name" className={field} value={newName} maxLength={100} autoFocus autoComplete="off" onChange={(e) => setNewName(e.target.value)} />
          </div>
          <DialogFooter className={footerCls}>
            <button type="button" className={btnQuiet} disabled={createMutation.isPending} onClick={() => setCreating(false)}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={nameBad || createMutation.isPending}>{createMutation.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Create workspace</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    </>
  );
}
