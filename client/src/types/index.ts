export interface User {
  id: number;
  username: string;
  fullName: string;
  email: string;
  role: string;
  openRouterApiKey?: string;
  createdAt: string;
}

export type JobStatus = "draft" | "review" | "active" | "closed";

/** A job as the new API returns it (ids are UUID strings, skills is a list). */
export interface Job {
  id: string;
  jobNumber: number;
  title: string;
  suggestedTitle: string | null;
  description: string | null;
  employmentType: string | null;
  department: string | null;
  urgency: string | null;
  skills: string[];
  teamContext: string | null;
  status: JobStatus;
  hipeopleLink: string | null;
  submittedBy: string | null;
  formTemplateId: string | null;
  postedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  candidateCount?: number;
}

export interface JobPlatform {
  id: string;
  jobId: string;
  platform: string;
  platformJobId?: string | null;
  postUrl?: string | null;
  status: string;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CandidateStatusValue =
  | "application_submitted" | "assessment_sent" | "assessment_completed" | "interview_1_sent" | "interview_1_scheduled"
  | "interview_1_completed" | "interview_2_scheduled" | "interview_2_completed" | "talent_pool" | "offer_sent" | "offer_accepted" | "rejected";

export interface Assessment { score: string | null; percentile: string | null; link: string | null; completedAt: string | null }

/** A candidate as the server returns it (list rows carry fewer fields than the detail view). */
export interface Candidate {
  id: string;
  jobId: string | null;
  jobTitle?: string | null;
  anonymizedAt?: string | null;
  name: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  source?: string | null;
  status: CandidateStatusValue;
  finalDecision: "pending" | "offer" | "talent_pool" | "rejected";
  skills: string[];
  experienceYears?: number | null;
  expectedSalary?: string | null;
  notes?: string | null;
  matchScore?: number | null;
  lastInterviewAt?: string | null;
  hasResume?: boolean;
  hasResumeFile?: boolean;
  resumeLink?: string | null;
  parsedResume?: any;
  /** The answers given on the application form, keyed by question id (empty for people added by hand). */
  applicationData?: Record<string, unknown> | null;
  job?: { id: string; title: string; jobNumber?: string | null; status: string } | null;
  assessment?: Assessment | null;
  createdAt: string;
  updatedAt: string;
}

export type InterviewStatus = "pending" | "scheduled" | "completed" | "no_show" | "cancelled";
export type EvaluationCriterion = "technical" | "communication" | "problem_solving" | "cultural_fit" | "leadership";
export type EvaluationRating = "Strong Hire" | "Hire" | "Neutral" | "Do Not Hire" | "Strong Do Not Hire";

/** One row of GET /api/interviews (candidateName and interviewerName are joined in; notes are blank for people who may not see them). */
export interface Interview {
  id: string;
  candidateId: string;
  candidateName?: string | null;
  interviewerId: string | null;
  interviewerName?: string | null;
  type: "phone" | "video" | "onsite";
  status: InterviewStatus;
  scheduledAt: string | null;
  conductedAt: string | null;
  videoUrl: string | null;
  notes: string | null;
  createdAt: string;
}

export interface Evaluation {
  id: string;
  interviewId: string;
  evaluatorId: string;
  evaluatorName?: string | null;
  overallRating: EvaluationRating;
  overallComments: string | null;
  scores: Partial<Record<EvaluationCriterion, { score: number; comment: string | null }>>;
  createdAt: string;
}

export interface Offer {
  id: string;
  candidateId: string;
  offerType: string;
  status: "draft" | "sent" | "accepted" | "declined" | "expired" | string;
  compensationAmount: string | null;
  compensationCurrency: string | null;
  compensationPeriod: string | null;
  compensationNotes: string | null;
  startDate: string | null;
  notes: string | null;
  hasContract: boolean;
  contractLink?: string | null;
  sentAt?: string | null;
  expiresAt?: string | null;
  respondedAt?: string | null;
  createdAt: string;
}

export interface ActivityLog {
  id: number;
  userId?: number;
  action: string;
  entityType: string;
  entityId: number;
  details?: any;
  timestamp: string;
  user?: User;
}

export interface DashboardStats {
  activeJobs: number;
  totalCandidates: number;
  scheduledInterviews: number;
  offersSent: number;
  totalHires: number;
}

export interface FunnelStats {
  applications: number;
  assessments: number;
  qualified: number;
  interviews: number;
  offers: number;
  hires: number;
  conversionRate: number;
}

export interface JobPerformance {
  id: number;
  title: string;
  type: string;
  department?: string;
  status: string;
  postedDate?: string;
  metrics: {
    applications: number;
    assessments: number;
    interviews: number;
    offers: number;
    hires: number;
    conversionRate: number;
  };
}
