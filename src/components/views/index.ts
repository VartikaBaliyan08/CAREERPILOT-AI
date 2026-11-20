// ============================================================================
// CareerPilot AI — View Registry (component mapping)
// ============================================================================
// Maps every ViewId to its component. The AppShell resolves the active view
// from the store through this record.
// ============================================================================

import type { ComponentType } from "react";
import type { ViewId } from "@/lib/types";
import { LoginView } from "@/components/views/login-view";
import { RegisterView } from "@/components/views/register-view";
import { OnboardingView } from "@/components/views/onboarding-view";
import { DashboardView } from "@/components/views/dashboard-view";
import { ResumeAnalyzerView } from "@/components/views/resume-analyzer-view";
import { JobMatchingView } from "@/components/views/job-matching-view";
import { QuestionGeneratorView } from "@/components/views/question-generator-view";
import { InterviewSetupView } from "@/components/views/interview-setup-view";
import { InterviewRoomView } from "@/components/views/interview-room-view";
import { PerformanceReportView } from "@/components/views/performance-report-view";
import { SpeechAnalyticsView } from "@/components/views/speech-analytics-view";
import { CareerRoadmapView } from "@/components/views/career-roadmap-view";
import { ProgressHistoryView } from "@/components/views/progress-history-view";

export const VIEW_COMPONENTS: Record<ViewId, ComponentType> = {
  login: LoginView,
  register: RegisterView,
  onboarding: OnboardingView,
  dashboard: DashboardView,
  "resume-analyzer": ResumeAnalyzerView,
  "job-matching": JobMatchingView,
  "question-generator": QuestionGeneratorView,
  "interview-setup": InterviewSetupView,
  "interview-room": InterviewRoomView,
  "performance-report": PerformanceReportView,
  "speech-analytics": SpeechAnalyticsView,
  "career-roadmap": CareerRoadmapView,
  "progress-history": ProgressHistoryView,
};
