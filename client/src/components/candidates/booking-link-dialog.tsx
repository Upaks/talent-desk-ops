import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

/** Shown when an interview invitation was created but no email went out: the personal link can be passed on by hand. */
export default function BookingLinkDialog({ link, onClose, title = "Send this booking link yourself", description = "The invitation is saved, but no email went out. This personal link lets the candidate pick a time. Anyone with it can book, so share it only with them." }: { link: string | null; onClose: () => void; title?: string; description?: string }) {
  const { toast } = useToast();
  return (
    <Dialog open={!!link} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Input readOnly value={link ?? ""} onFocus={(e) => e.currentTarget.select()} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={async () => { try { await navigator.clipboard.writeText(link ?? ""); toast({ title: "Link copied" }); } catch { toast({ title: "Copy failed", description: "Select the link and copy it by hand.", variant: "destructive" }); } }}>Copy link</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
