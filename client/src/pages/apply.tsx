import { useState, useEffect, useRef, useCallback } from "react";
import { apiJson } from "@/lib/api";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { useLocation, useParams } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, CheckCircle, Upload, ChevronRight, ChevronLeft } from "lucide-react";
import { Turnstile } from "@/components/ui/turnstile";

interface FormField {
  id: string;
  type: "text" | "email" | "phone" | "textarea" | "number" | "select" | "multiselect" | "radio" | "checkbox" | "file" | "date" | "time" | "datetime" | "rating" | "scale" | "url" | "section" | "pagebreak";
  label: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  validation?: {
    min?: number;
    max?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
  };
  settings?: {
    allowMultiple?: boolean;
    accept?: string;
    min?: number;
    max?: number;
    step?: number;
    rows?: number;
    showWhen?: { fieldId: string; operator: "equals" | "notEquals" | "contains" | "empty"; value?: string };
  };
}

/** Used when the job's form has no questions yet, so people can still apply. */
const BASIC_FIELDS: FormField[] = [
  { id: "name", type: "text", label: "Full name", required: true },
  { id: "email", type: "email", label: "Email address", required: true },
  { id: "phone", type: "phone", label: "Phone number", required: false },
];

/** Same rule the server uses for conditional questions. */
function isVisible(f: FormField, answers: Record<string, any>): boolean {
  const w = f.settings?.showWhen;
  if (!w) return true;
  const v = answers[w.fieldId];
  const t = Array.isArray(v) ? v.join(",") : v === undefined || v === null ? "" : String(v);
  switch (w.operator) {
    case "equals": return t === (w.value ?? "");
    case "notEquals": return t !== (w.value ?? "");
    case "contains": return t.includes(w.value ?? "");
    case "empty": return t === "";
  }
  return true;
}

const isBlank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** What the public job endpoint returns: the job and the form it uses, nothing else about the company. */
interface PublicJob {
  company: string;
  title: string;
  description: string | null;
  department: string | null;
  employmentType: string | null;
  skills: string[];
  acceptingApplications: boolean;
  form: { name: string | null; fields: FormField[]; settings: { successMessage?: string; redirectUrl?: string } };
}

const pick = (fields: FormField[], id: string, type: FormField["type"]) => fields.find((f) => f.id === id) ?? fields.find((f) => f.type === type);

export default function ApplyPage() {
  usePageScroll();
  const [, setLocation] = useLocation();
  const params = useParams();
  const jobId = params?.jobId && /^[0-9a-f-]{36}$/i.test(params.jobId) ? params.jobId : null;
  const { toast } = useToast();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [consent, setConsent] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [capNonce, setCapNonce] = useState(0); // a CAPTCHA answer works once; each upload or submit needs a fresh one
  const captchaRef = useRef<string | null>(null);
  const onCaptcha = useCallback((t: string) => { captchaRef.current = t; setCaptcha(t); }, []);
  const freshCaptcha = async () => {
    for (let i = 0; i < 100; i++) { if (captchaRef.current) { const t = captchaRef.current; captchaRef.current = null; setCaptcha(null); setCapNonce((n) => n + 1); return t; } await new Promise((r) => setTimeout(r, 200)); }
    throw new Error("The security check did not finish. Please try again.");
  };

  // The job and its form come from one public endpoint (no sign-in needed)
  const { data: job, isLoading: isLoadingJob } = useQuery<PublicJob>({
    queryKey: [`/api/public/jobs/${jobId}`],
    enabled: !!jobId,
  });
  const formTemplate = job ? { ...job.form, fields: job.form.fields?.length ? job.form.fields : BASIC_FIELDS } : undefined;
  const isLoadingTemplate = false;

  // Reset to first page when template changes
  useEffect(() => {
    if (formTemplate) {
      setCurrentPage(0);
    }
  }, [job]);

  // Submit application mutation
  const submitApplicationMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      return await apiJson("POST", `/api/public/jobs/${jobId}/apply`, data);
    },
    onSuccess: () => {
      setSubmitted(true);
      const redirect = job?.form.settings.redirectUrl;
      if (redirect && redirect.startsWith("https://")) setTimeout(() => { window.location.href = redirect; }, 3000);
    },
    onError: (error: Error) => {
      toast({ title: "Failed to submit application", description: error.message, variant: "destructive" });
    },
  });

  const handleFieldChange = (fieldId: string, value: any) => {
    setFormData({ ...formData, [fieldId]: value });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "File too large",
          description: "Resume must be less than 5MB",
          variant: "destructive",
        });
        return;
      }
      setResumeFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!jobId) {
      toast({
        title: "Error",
        description: "Invalid job application link",
        variant: "destructive",
      });
      return;
    }

    // Validate required fields (only non-pagebreak, non-section fields)
    if (formTemplate) {
      for (const field of formTemplate.fields) {
        if (field.type !== 'pagebreak' && field.type !== 'section' && field.required && isVisible(field, formData) && isBlank(formData[field.id]) && field.type !== 'file') {
          toast({
            title: "Validation error",
            description: `${field.label} is required`,
            variant: "destructive",
          });
          return;
        }
      }
    }

    if (!consent) {
      toast({ title: "Consent needed", description: "Please tick the box to agree to how your application is used.", variant: "destructive" });
      return;
    }
    const fields = formTemplate?.fields ?? [];
    const nameField = pick(fields, "name", "text"), emailField = pick(fields, "email", "email"), phoneField = pick(fields, "phone", "phone");
    const name = String(formData[nameField?.id ?? "name"] ?? "").trim(), email = String(formData[emailField?.id ?? "email"] ?? "").trim();
    const phone = String(formData[phoneField?.id ?? "phone"] ?? "").trim();
    if (!name || !email) {
      toast({ title: "Validation error", description: "Your name and email address are required", variant: "destructive" });
      return;
    }

    // Upload the résumé first (stored privately by our server; the browser never talks to the storage service)
    let resumePath: string | undefined;
    if (resumeFile) {
      setIsUploading(true);
      try {
        const body = new FormData();
        body.append("captchaToken", await freshCaptcha());
        body.append("resume", resumeFile);
        resumePath = (await apiJson<{ resumePath: string }>("POST", `/api/public/jobs/${jobId}/resume`, body)).resumePath;
      } catch (error: any) {
        toast({ title: "Failed to upload resume", description: error?.message || "Please try again.", variant: "destructive" });
        setIsUploading(false);
        return; // a failed upload stops the submission
      } finally {
        setIsUploading(false);
      }
    }

    // Answers to the form's own questions (the server checks them against the form again)
    const answers: Record<string, unknown> = {};
    for (const field of fields) {
      if (field.type === "file" || field.type === "pagebreak" || field.type === "section" || !isVisible(field, formData)) continue;
      const v = formData[field.id];
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
      answers[field.id] = v;
    }

    let captchaToken: string;
    try { captchaToken = await freshCaptcha(); }
    catch (error: any) { toast({ title: "Security check", description: error.message, variant: "destructive" }); return; }
    submitApplicationMutation.mutate({ name, email, ...(phone ? { phone } : {}), ...(resumePath ? { resumePath } : {}), answers, consent: true, captchaToken });
  };

  if (!jobId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-md p-8 max-w-md w-full text-center">
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Invalid Application Link</h1>
          <p className="text-slate-600">The application link you used is invalid or expired.</p>
        </div>
      </div>
    );
  }

  if (isLoadingJob || isLoadingTemplate) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-md p-8 max-w-md w-full text-center">
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Job Not Found</h1>
          <p className="text-slate-600">This job posting is no longer available.</p>
        </div>
      </div>
    );
  }

  if (!job.acceptingApplications) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-md p-8 max-w-md w-full text-center">
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Applications closed</h1>
          <p className="text-slate-600">This form is no longer accepting applications.</p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-md p-8 max-w-md w-full text-center">
          <CheckCircle className="h-16 w-16 text-green-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Application Submitted!</h1>
          <p className="text-slate-600 mb-4">
            {job.form.settings.successMessage ?? <>Thank you for applying to <strong>{job.title}</strong>. We've received your application and will review it shortly.</>}
          </p>
        </div>
      </div>
    );
  }

  // Split fields into pages based on pagebreaks
  const pages = formTemplate ? formTemplate.fields.reduce((acc: FormField[][], field) => {
    if (field.type === "pagebreak") {
      acc.push([]); // Start new page
    } else if (acc.length === 0) {
      acc.push([field]); // First page
    } else {
      acc[acc.length - 1].push(field); // Add to current page
    }
    return acc;
  }, []).filter((pg) => pg.length > 0) : []; // two page breaks in a row (or one at the very start or end) must not make an empty page

  const totalPages = pages.length || 1;
  const currentFields = pages[currentPage] || [];
  const isLastPage = currentPage === totalPages - 1;

  // Validate current page before moving forward
  const validateCurrentPage = () => {
    for (const field of currentFields) {
      if (field.type !== 'pagebreak' && field.type !== 'section' && field.required && isVisible(field, formData) && isBlank(formData[field.id]) && field.type !== 'file') {
        return { valid: false, field: field.label };
      }
    }
    return { valid: true };
  };

  const handleNext = () => {
    const validation = validateCurrentPage();
    if (!validation.valid) {
      toast({
        title: "Validation error",
        description: `${validation.field} is required`,
        variant: "destructive",
      });
      return;
    }
    setCurrentPage(Math.min(totalPages - 1, currentPage + 1));
    // Scroll to top of form
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrevious = () => {
    setCurrentPage(Math.max(0, currentPage - 1));
    // Scroll to top of form
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderField = (field: FormField) => {
    if (field.type === "section") {
      return (
        <div key={field.id} className="py-4">
          <div className="border-t my-4"></div>
          <h3 className="text-lg font-semibold text-slate-900">{field.label}</h3>
          {field.description && (
            <p className="text-sm text-slate-500 mt-1">{field.description}</p>
          )}
          <div className="border-t my-4"></div>
        </div>
      );
    }

    return (
      <div key={field.id} className="space-y-2">
        <Label htmlFor={field.id}>
          {field.label}
          {field.required && <span className="text-red-500 ml-1">*</span>}
        </Label>
        {field.description && (
          <p className="text-xs text-slate-500">{field.description}</p>
        )}
        
        {field.type === "text" && (
          <Input
            id={field.id}
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            placeholder={field.placeholder}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "email" && (
          <Input
            id={field.id}
            type="email"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            placeholder={field.placeholder}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "phone" && (
          <Input
            id={field.id}
            type="tel"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            placeholder={field.placeholder}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "textarea" && (
          <Textarea
            id={field.id}
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            placeholder={field.placeholder}
            required={field.required}
            rows={field.settings?.rows || 4}
            className="mt-1"
          />
        )}

        {field.type === "number" && (
          <Input
            id={field.id}
            type="number"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value === "" ? "" : Number(e.target.value))}
            placeholder={field.placeholder}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "select" && field.options && (
          <Select
            value={formData[field.id] || ""}
            onValueChange={(value) => handleFieldChange(field.id, value)}
          >
            <SelectTrigger className="mt-1">
              <SelectValue placeholder={field.placeholder || "Select an option"} />
            </SelectTrigger>
            <SelectContent>
              {field.options.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {field.type === "multiselect" && field.options && (
          <div className="mt-2 space-y-2">
            {field.options.map((option) => (
              <div key={option} className="flex items-center space-x-2">
                <Checkbox
                  id={`${field.id}-${option}`}
                  checked={(formData[field.id] || []).includes(option)}
                  onCheckedChange={(checked) => {
                    const current = formData[field.id] || [];
                    if (checked) {
                      handleFieldChange(field.id, [...current, option]);
                    } else {
                      handleFieldChange(field.id, current.filter((v: string) => v !== option));
                    }
                  }}
                />
                <Label htmlFor={`${field.id}-${option}`} className="font-normal">
                  {option}
                </Label>
              </div>
            ))}
          </div>
        )}

        {field.type === "radio" && field.options && (
          <div className="mt-2 space-y-2">
            {field.options.map((option) => (
              <div key={option} className="flex items-center space-x-2">
                <input
                  type="radio"
                  id={`${field.id}-${option}`}
                  name={field.id}
                  value={option}
                  checked={formData[field.id] === option}
                  onChange={(e) => handleFieldChange(field.id, e.target.value)}
                  className="h-4 w-4 text-primary"
                />
                <Label htmlFor={`${field.id}-${option}`} className="font-normal">
                  {option}
                </Label>
              </div>
            ))}
          </div>
        )}

        {field.type === "checkbox" && field.options && (
          <div className="mt-2 space-y-2">
            {field.options.map((option) => (
              <div key={option} className="flex items-center space-x-2">
                <Checkbox
                  id={`${field.id}-${option}`}
                  checked={(formData[field.id] || []).includes(option)}
                  onCheckedChange={(checked) => {
                    const current = formData[field.id] || [];
                    if (checked) {
                      handleFieldChange(field.id, [...current, option]);
                    } else {
                      handleFieldChange(field.id, current.filter((v: string) => v !== option));
                    }
                  }}
                />
                <Label htmlFor={`${field.id}-${option}`} className="font-normal">
                  {option}
                </Label>
              </div>
            ))}
          </div>
        )}

        {field.type === "file" && (
          <div className="mt-1">
            <Input
              id={field.id}
              type="file"
              accept=".pdf,application/pdf"
              multiple={field.settings?.allowMultiple || false}
              onChange={handleFileChange}
              required={field.required}
              className="cursor-pointer"
            />
            {resumeFile && (
              <p className="text-sm text-slate-500 mt-1">
                Selected: {resumeFile.name}
              </p>
            )}
          </div>
        )}

        {field.type === "date" && (
          <Input
            id={field.id}
            type="date"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "time" && (
          <Input
            id={field.id}
            type="time"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "datetime" && (
          <Input
            id={field.id}
            type="datetime-local"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            required={field.required}
            className="mt-1"
          />
        )}

        {field.type === "rating" && (
          <div className="flex items-center gap-2 mt-2">
            {Array.from({ length: field.settings?.max || 5 }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleFieldChange(field.id, idx + 1)}
                className={`transition-colors ${
                  (formData[field.id] || 0) > idx
                    ? "text-yellow-400 fill-yellow-400"
                    : "text-slate-300"
                }`}
              >
                <svg className="h-8 w-8" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
              </button>
            ))}
          </div>
        )}

        {field.type === "scale" && (
          <div className="space-y-2 mt-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{field.settings?.min || 0}</span>
              <span>{field.settings?.max || 10}</span>
            </div>
            <input
              type="range"
              min={field.settings?.min || 0}
              max={field.settings?.max || 10}
              step={field.settings?.step || 1}
              value={formData[field.id] || field.settings?.min || 0}
              onChange={(e) => handleFieldChange(field.id, parseFloat(e.target.value))}
              className="w-full"
            />
            <div className="text-center text-sm text-slate-600">
              {formData[field.id] || field.settings?.min || 0}
            </div>
          </div>
        )}

        {field.type === "url" && (
          <Input
            id={field.id}
            type="url"
            value={formData[field.id] || ""}
            onChange={(e) => handleFieldChange(field.id, e.target.value)}
            placeholder={field.placeholder || "https://example.com"}
            required={field.required}
            className="mt-1"
          />
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Job Header */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h1 className="text-3xl font-bold text-slate-900 mb-2">{job.title}</h1>
          <div className="flex items-center gap-4 text-sm text-slate-600">
            <span>{job.employmentType ?? ""}</span>
            {job.department && <span>• {job.department}</span>}
          </div>
        </div>

        {/* Application Form */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold text-slate-900 mb-6">Application Form</h2>
          
          {formTemplate ? (
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Progress Indicator */}
              {totalPages > 1 && (
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-slate-700">
                      Page {currentPage + 1} of {totalPages}
                    </span>
                    <span className="text-xs text-slate-500">
                      {Math.round(((currentPage + 1) / totalPages) * 100)}% Complete
                    </span>
                  </div>
                  <div className="flex gap-1">
                    {Array.from({ length: totalPages }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-2 flex-1 rounded-full transition-colors ${
                          idx === currentPage
                            ? "bg-primary"
                            : idx < currentPage
                            ? "bg-primary/50"
                            : "bg-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Current Page Fields */}
              {currentFields.filter((field) => isVisible(field, formData)).map((field) => renderField(field))}

              {isLastPage && (
                <div className="space-y-4 border-t pt-4">
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
                    <span>I agree that {job.company} may store and use my application details, including my résumé, to assess my application and contact me about it.</span>
                  </label>
                  <div className="flex justify-center"><Turnstile key={capNonce} onVerify={onCaptcha} theme="light" /></div>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="pt-6 border-t">
                {totalPages > 1 ? (
                  <div className="flex items-center justify-between gap-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handlePrevious}
                      disabled={currentPage === 0}
                      size="lg"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" />
                      Previous
                    </Button>
                    
                    {isLastPage ? (
                      <Button
                        type="submit"
                        className="flex-1"
                        disabled={submitApplicationMutation.isPending || isUploading || !consent}
                        size="lg"
                      >
                        {submitApplicationMutation.isPending || isUploading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            {isUploading ? "Uploading resume..." : "Submitting..."}
                          </>
                        ) : (
                          "Submit Application"
                        )}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        onClick={handleNext}
                        size="lg"
                        className="flex-1"
                      >
                        Next
                        <ChevronRight className="ml-2 h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ) : (
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitApplicationMutation.isPending || isUploading || !consent}
                    size="lg"
                  >
                    {submitApplicationMutation.isPending || isUploading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {isUploading ? "Uploading resume..." : "Submitting..."}
                      </>
                    ) : (
                      "Submit Application"
                    )}
                  </Button>
                )}
              </div>
            </form>
          ) : (
            <div className="text-center py-8 text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
              <p>Loading application form...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
