import { useState, useEffect, useRef, useCallback } from "react";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { useParams } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Turnstile } from "@/components/ui/turnstile";
import { Loader2, Calendar, CheckCircle } from "lucide-react";
import { format, parseISO } from "date-fns";
import { useNoReferrer } from "@/lib/use-no-referrer";

interface Slot { start: string; end: string }
interface BookingInfo { interviewerName: string; company: string; timeZone: string; slotMinutes: number }

const SLUG_RE = /^[A-Za-z0-9_-]{22,128}$/;
const CODE_RE = /^[0-9a-f]{48}$/;

export default function BookPage() {
  useNoReferrer();
  const { slug: slugParam } = useParams<{ slug: string }>(); 
  const slug = slugParam && SLUG_RE.test(slugParam) ? slugParam : null;
  const { toast } = useToast();

  // The personal code arrives in the link. Keep it in memory and take it out of the address bar right away.
  const [code] = useState<string | null>(() => { const c = new URLSearchParams(window.location.search).get("code"); return c && CODE_RE.test(c) ? c : null; });
  useEffect(() => { if (window.location.search) window.history.replaceState(null, "", window.location.pathname); }, []);

  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<Slot | null>(null);
  const [capNonce, setCapNonce] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const onCaptcha = useCallback((t: string) => { tokenRef.current = t; setHasToken(true); }, []);

  usePageScroll(); // this page scrolls (the app shell normally does not)

  const { data: info, isLoading: loadingInfo, error: infoError } = useQuery<BookingInfo>({ queryKey: [`/api/public/booking/${slug}`], enabled: !!slug });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [range] = useState(() => { const from = new Date(); return { from: from.toISOString(), to: new Date(from.getTime() + 14 * 86_400_000 - 60_000).toISOString() }; });
  const { data: slotData, isLoading: loadingSlots, error: slotsError } = useQuery<{ slots: Slot[] }>({
    queryKey: [`/api/public/booking/${slug}/slots?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`],
    enabled: !!slug && !!info,
  });

  const byDay = (slotData?.slots ?? []).reduce<Record<string, Slot[]>>((a, s) => { (a[format(parseISO(s.start), "yyyy-MM-dd")] ||= []).push(s); return a; }, {});
  const days = Object.keys(byDay).sort();

  const book = useMutation({
    mutationFn: async () => {
      const captchaToken = tokenRef.current;
      tokenRef.current = null; setHasToken(false); setCapNonce((n) => n + 1); // a security-check answer works once
      if (!captchaToken) throw new Error("Please wait for the security check to finish, then try again.");
      return apiJson("POST", `/api/public/booking/${slug}/book`, { email: email.trim(), start: slot!.start, captchaToken, code });
    },
    onSuccess: () => { setDone(slot); window.scrollTo({ top: 0 }); },
    onError: (e: Error) => {
      // the time may just have been taken: reload the free times and let the person choose again
      setSlot(null);
      queryClient.invalidateQueries({ queryKey: [`/api/public/booking/${slug}/slots?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`] });
      toast({ title: "Could not book that time", description: e.message, variant: "destructive" });
    },
  });

  const Centered = ({ children }: { children: React.ReactNode }) => (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4"><Card className="w-full max-w-md"><CardContent className="pt-6 text-center">{children}</CardContent></Card></div>
  );

  if (!slug || !code) return <Centered><p className="text-red-600">This booking link is not complete. Please open the full link from your invitation email again.</p></Centered>;
  if (loadingInfo) return <Centered><Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" /></Centered>;
  if (!info) return <Centered><p className="text-red-600">{(infoError as { status?: number } | null)?.status === 404 ? "This booking link is not valid any more. Please ask for a new invitation." : "The booking page could not be loaded. Please try again in a moment."}</p></Centered>;

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">{done ? "Interview scheduled" : "Schedule your interview"}</CardTitle>
            <CardDescription>{done ? "Your interview is booked." : `${info.company}: book ${info.slotMinutes} minutes with ${info.interviewerName}. Times are shown in your time zone (${zone}).`}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 pb-8">
            {done ? (
              <div className="text-center py-8">
                <div className="flex justify-center mb-4"><div className="rounded-full bg-green-100 p-4"><CheckCircle className="h-12 w-12 text-green-600" /></div></div>
                <h2 className="text-2xl font-semibold text-gray-900 mb-2">You're all set!</h2>
                <div className="bg-gray-50 border rounded-lg p-6 my-6 inline-block">
                  <p className="text-xl font-semibold text-gray-900">{format(parseISO(done.start), "EEEE, MMMM d, yyyy")}</p>
                  <p className="text-lg text-gray-700 mt-1">{format(parseISO(done.start), "h:mm a")} ({zone})</p>
                </div>
                <p className="text-sm text-gray-500">You will get a calendar invitation at the email address you entered.</p>
              </div>
            ) : (<>
              <div className="max-w-md">
                <Label htmlFor="bk-email">Your email address *</Label>
                <Input id="bk-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="The address this invitation was sent to" />
              </div>
              <div>
                <Label>Pick a date *</Label>
                {loadingSlots ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
                  : slotsError ? <p className="text-sm text-red-700 mt-2">{(slotsError as Error).message}</p>
                  : days.length === 0 ? <p className="text-sm text-muted-foreground mt-2">No times are free in the next 14 days. Please contact the team.</p> : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 mt-2">
                    {days.map((d) => (
                      <Button key={d} variant={day === d ? "default" : "outline"} onClick={() => { setDay(d); setSlot(null); }} className="h-auto py-3 flex flex-col">
                        <span className="text-xs opacity-70">{format(parseISO(d), "EEE")}</span><span className="text-lg font-semibold">{format(parseISO(d), "d")}</span><span className="text-xs opacity-70">{format(parseISO(d), "MMM")}</span>
                      </Button>
                    ))}
                  </div>)}
              </div>
              {day && (
                <div>
                  <Label>Pick a time *</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mt-2">
                    {byDay[day]?.map((s) => <Button key={s.start} variant={slot?.start === s.start ? "default" : "outline"} onClick={() => setSlot(s)} className="h-auto py-2">{format(parseISO(s.start), "h:mm a")}</Button>)}
                  </div>
                </div>
              )}
              {slot && (
                <div className="pt-4 border-t space-y-4">
                  <p className="text-sm text-green-900 bg-green-50 border border-green-200 rounded-lg p-3">{format(parseISO(slot.start), "EEEE, MMMM d, yyyy 'at' h:mm a")}</p>
                  <div className="flex justify-center"><Turnstile key={capNonce} onVerify={onCaptcha} onExpire={() => { tokenRef.current = null; setHasToken(false); }} theme="light" /></div>
                  <Button className="w-full" size="lg" disabled={book.isPending || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !hasToken} onClick={() => book.mutate()}>
                    {book.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Booking...</> : <><Calendar className="h-4 w-4 mr-2" />Book interview</>}
                  </Button>
                </div>
              )}
            </>)}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
