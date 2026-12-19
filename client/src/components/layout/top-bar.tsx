import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useState } from "react";
import HiringIntakeForm from "../jobs/hiring-intake-form";
import { useAuth } from "@/hooks/use-auth";
import NotificationBell from "../notifications/notification-bell";

interface TopBarProps {
  title: string;
  showNewHiringButton?: boolean;
  showAddCandidateButton?: boolean;
  onNewHiring?: () => void;
  onAddCandidate?: () => void;
}

export default function TopBar({ 
  title, 
  showNewHiringButton = true,
  showAddCandidateButton = false,
  onNewHiring,
  onAddCandidate
}: TopBarProps) {
  const { user } = useAuth();
  // creating a job needs project manager or above
  const canCreateJob = ["admin", "ceo", "coo", "director", "projectManager"].includes(user?.role ?? "");
  const [hiringFormOpen, setHiringFormOpen] = useState(false);
  
  const handleNewHiring = () => {
    if (onNewHiring) {
      onNewHiring();
    } else {
      setHiringFormOpen(true);
    }
  };

  const handleAddCandidate = () => {
    if (onAddCandidate) {
      onAddCandidate();
    }
  };
  
  return (
    <div className="z-10 border-b border-[var(--lp-line)] bg-[var(--lp-paper)]">
      <div className="px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex items-center justify-between">
          <h1 className="lp-serif text-[32px] leading-none text-[var(--lp-ink)]">{title}</h1>
          
          <div className="ml-4 flex items-center gap-3 md:ml-6">
            <NotificationBell />
            
            {showAddCandidateButton && (
              <Button
                className="flex items-center rounded-[3px] bg-[var(--lp-green)] text-[var(--lp-paper)] shadow-none hover:bg-[#173d2f]"
                onClick={handleAddCandidate}
              >
                <Plus className="h-5 w-5 mr-1" />
                Add Candidate
              </Button>
            )}
            
            {showNewHiringButton && canCreateJob && (
              <Button
                className="flex items-center rounded-[3px] bg-[var(--lp-green)] text-[var(--lp-paper)] shadow-none hover:bg-[#173d2f]"
                onClick={handleNewHiring}
              >
                <Plus className="h-5 w-5 mr-1" />
                New Hiring Request
              </Button>
            )}
          </div>
        </div>
      </div>
      
      {hiringFormOpen && (
        <HiringIntakeForm 
          open={hiringFormOpen} 
          onOpenChange={setHiringFormOpen} 
        />
      )}
    </div>
  );
}
