import { useMutation } from "@tanstack/react-query";
import { apiJson, setWorkspace } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Building2, ChevronDown, Check, Loader2 } from "lucide-react";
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

  // Don't show if user only has one account
  if (isLoading || accounts.length <= 1) {
    return null;
  }

  const currentAccount = accounts.find(acc => acc.accountId === activeAccountId) || accounts[0];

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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
