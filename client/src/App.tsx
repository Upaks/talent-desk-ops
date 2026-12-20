import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/use-auth";
import { ProtectedRoute } from "@/lib/protected-route";

import NotFound from "@/pages/not-found";
import AuthPage from "@/pages/auth-page";
import AuthCompletePage from "@/pages/auth-complete";
import AuthForgotPage from "@/pages/auth-forgot";
import AuthResetPage from "@/pages/auth-reset";
import LandingPage from "@/pages/landing";
import Dashboard from "@/pages/dashboard";
import Jobs from "@/pages/jobs";
import CandidateScreener from "@/pages/candidate-screener";
import Interviews from "@/pages/interviews";
import InterviewGrading from "@/pages/interview-grading";
import CooReview from "@/pages/coo-review";
import Analytics from "@/pages/analytics";
import Settings from "@/pages/settings";
import Forms from "@/pages/forms";
import FormBuilderPage from "@/pages/form-builder-page";
import FormResponsesPage from "@/pages/form-responses-page";
import ApplyPage from "@/pages/apply";
import AcceptOfferPage from "@/pages/accept-offer";
import AcceptInvitePage from "@/pages/accept-invite";
import BookPage from "@/pages/book";
import Integrations from "@/pages/integrations";
import Notifications from "@/pages/notifications";
import Workflows from "@/pages/workflows";
import WorkflowBuilderPage from "@/pages/workflow-builder";
import { ThemeProvider } from "next-themes";
import { UserRoles } from "@shared/schema";

function Router() {
  return (
    <Switch>
      {/* Public landing – logged-in users redirect to /dashboard from within LandingPage */}
      <Route path="/" component={LandingPage} />
      
      {/* Dashboard is accessible to all authenticated users */}
      <ProtectedRoute path="/dashboard" component={Dashboard} />
      
      {/* Job Postings - accessible to all authenticated users */}
      <ProtectedRoute path="/jobs" component={Jobs} />
      
      {/* Candidate screening for HR and above */}
      <ProtectedRoute 
        path="/candidates" 
        component={CandidateScreener} 
        roles={[UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      <ProtectedRoute 
        path="/candidate-screener" 
        component={CandidateScreener} 
        roles={[UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      
      {/* Interviews page - accessible to all authenticated users */}
      <ProtectedRoute path="/interviews" component={Interviews} />
      
      {/* Interview grading for all authenticated users */}
      <ProtectedRoute path="/interviews/:id" component={InterviewGrading} />
      
      {/* Forms page - list */}
      <ProtectedRoute 
        path="/forms" 
        component={Forms}
        roles={[UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      {/* Form builder - full width, no sidebar */}
      <ProtectedRoute 
        path="/forms/new" 
        component={FormBuilderPage}
        roles={[UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      <ProtectedRoute 
        path="/forms/:id/edit" 
        component={FormBuilderPage}
        roles={[UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      <ProtectedRoute 
        path="/forms/:id/responses" 
        component={FormResponsesPage}
        roles={[UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      
      {/* Final reviews for COO, CEO, Director and Admin only */}
      <ProtectedRoute 
        path="/reviews" 
        component={CooReview} 
        roles={[UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]} 
      />
      
      {/* Analytics for Project Managers, COO, CEO, Director and Admin only */}
      <ProtectedRoute 
        path="/analytics" 
        component={Analytics}
        roles={[UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN]}
      />
      
      {/* Settings: personal sections for everyone; workspace sections inside the page stay with Admin, CEO and COO */}
      <ProtectedRoute 
        path="/settings" 
        component={Settings}
      />
      
      {/* Integrations page - accessible to all authenticated users */}
      <ProtectedRoute 
        path="/integrations" 
        component={Integrations}
      />
      
      {/* Notifications page - accessible to all authenticated users */}
      <ProtectedRoute 
        path="/notifications" 
        component={Notifications}
      />
      
      {/* Workflows page - accessible to all authenticated users */}
      <ProtectedRoute 
        path="/workflows" 
        component={Workflows}
      />
      
      {/* Workflow Builder - full page */}
      <ProtectedRoute 
        path="/workflows/new" 
        component={WorkflowBuilderPage}
      />
      <ProtectedRoute 
        path="/workflows/:id/edit" 
        component={WorkflowBuilderPage}
      />
      
      {/* Public routes - no authentication required */}
      <Route path="/auth" component={AuthPage} />
      <Route path="/auth/complete" component={AuthCompletePage} />
      <Route path="/auth/forgot" component={AuthForgotPage} />
      <Route path="/auth/reset" component={AuthResetPage} />
      <Route path="/apply/:jobId" component={ApplyPage} />
      <Route path="/accept-offer/:token" component={AcceptOfferPage} />
      <Route path="/invite/:token" component={AcceptInvitePage} />
      <Route path="/book/:slug" component={BookPage} />
      
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="light">
        <AuthProvider>
          <TooltipProvider>
            <Toaster />
            <Router />
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
