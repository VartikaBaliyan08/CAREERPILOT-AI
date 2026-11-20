"use client";

// ============================================================================
// CareerPilot AI — Onboarding View (Phase 2 scaffold, onboarding chrome)
// ============================================================================
// Profile preference form with real controls and local state. Submission is
// intentionally disabled until the Authentication module lands.
// ============================================================================

import { useState } from "react";
import { Info } from "lucide-react";
import { VIEW_META } from "@/lib/navigation";
import { useAppStore } from "@/stores/app-store";
import { AppIcon } from "@/components/shared/icon-registry";
import { GlassCard } from "@/components/shared/glass-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const EXPERIENCE_LEVELS = ["Student", "Junior", "Mid", "Senior", "Lead"] as const;

type InterviewMode = "text" | "voice";

export function OnboardingView() {
  const setView = useAppStore((s) => s.setView);
  const meta = VIEW_META.onboarding;
  const [targetRole, setTargetRole] = useState("");
  const [experience, setExperience] = useState<string>("");
  const [mode, setMode] = useState<InterviewMode>("text");

  return (
    <GlassCard className="w-full p-8">
      <div className="flex flex-col items-center text-center">
        <span className="flex size-12 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/15 to-blue-500/15">
          <AppIcon name={meta.icon} className="text-violet-300" size={22} />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-slate-100">
          {meta.label}
        </h1>
        <p className="mt-1 text-sm text-slate-400">{meta.description}</p>
      </div>

      <form className="mt-6 space-y-5" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-2">
          <Label htmlFor="onboarding-role">Target role</Label>
          <Input
            id="onboarding-role"
            type="text"
            placeholder="e.g. Backend Engineer"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="onboarding-experience">Experience level</Label>
          <Select value={experience} onValueChange={(value) => setExperience(value)}>
            <SelectTrigger id="onboarding-experience" className="w-full">
              <SelectValue placeholder="Select your level" />
            </SelectTrigger>
            <SelectContent>
              {EXPERIENCE_LEVELS.map((level) => (
                <SelectItem key={level} value={level}>
                  {level}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-200">
            Preferred interview mode
          </legend>
          <RadioGroup
            value={mode}
            onValueChange={(value) => setMode(value as InterviewMode)}
            className="grid grid-cols-2 gap-3"
          >
            <Label
              htmlFor="mode-text"
              className="min-h-[44px] cursor-pointer items-center justify-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 font-normal has-[button[data-state=checked]]:border-violet-400/40 has-[button[data-state=checked]]:bg-violet-500/10"
            >
              <RadioGroupItem value="text" id="mode-text" />
              <span className="text-sm text-slate-300">Text</span>
            </Label>
            <Label
              htmlFor="mode-voice"
              className="min-h-[44px] cursor-pointer items-center justify-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 font-normal has-[button[data-state=checked]]:border-violet-400/40 has-[button[data-state=checked]]:bg-violet-500/10"
            >
              <RadioGroupItem value="voice" id="mode-voice" />
              <span className="text-sm text-slate-300">Voice</span>
            </Label>
          </RadioGroup>
        </fieldset>

        <Button type="submit" disabled className="min-h-[44px] w-full">
          Continue
        </Button>
        <p className="text-center text-xs text-slate-500">
          Onboarding saves nothing until Phase 2 wiring lands.
        </p>
      </form>

      <Alert className="mt-6 border-blue-400/20 bg-blue-500/[0.06] [&>svg]:text-blue-400">
        <Info className="size-4" />
        <AlertTitle className="text-slate-200">
          Authentication &amp; onboarding ship in Phase 2
        </AlertTitle>
        <AlertDescription className="text-slate-400">
          The foundation already includes the JWT libraries (jose + bcryptjs),
          schema contracts and validation schemas; wiring lands with the
          Authentication module.
        </AlertDescription>
      </Alert>

      <div className="mt-4 text-center">
        <Button
          variant="ghost"
          size="sm"
          className="text-slate-400 hover:text-slate-200"
          onClick={() => setView("dashboard")}
        >
          Back to dashboard
        </Button>
      </div>
    </GlassCard>
  );
}
