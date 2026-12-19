import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const DEFAULT = "__default";

/** Lets the person choose which application form a job uses. "" means the workspace default form. */
export default function FormPicker({ value, onChange, id, disabled }: { value: string; onChange: (v: string) => void; id: string; disabled?: boolean }) {
  const { data } = useQuery<{ id: string; name: string; isDefault: boolean }[]>({ queryKey: ["/api/form-templates"] });
  const items = Array.isArray(data) ? data : [];
  return (
    <div>
      <Label htmlFor={id}>Application form</Label>
      <Select disabled={disabled} value={value || DEFAULT} onValueChange={(v) => onChange(v === DEFAULT ? "" : v)}>
        <SelectTrigger id={id}><SelectValue placeholder="Default form" /></SelectTrigger>
        <SelectContent>
          <SelectItem value={DEFAULT}>Default form</SelectItem>
          {items.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}{t.isDefault ? " (default)" : ""}</SelectItem>)}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground mt-1">The questions applicants answer. Build forms on the Forms page.</p>
    </div>
  );
}
