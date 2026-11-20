"use client";

import { ModulePlaceholder } from "@/components/shared/module-placeholder";

const FEATURES = [
  "PDF/DOCX parsing pipeline powered by Tika",
  "ATS compatibility scoring with actionable checks",
  "Structured experience and education extraction",
  "Automated skill tagging into the candidate graph",
];

export function ResumeAnalyzerView() {
  return <ModulePlaceholder viewId="resume-analyzer" features={FEATURES} />;
}
