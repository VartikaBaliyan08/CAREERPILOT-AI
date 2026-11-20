"use client";

// ============================================================================
// CareerPilot AI — Onboarding View (Phase 2, ACTIVE)
// ============================================================================
// Three-step profile wizard (Goals / Level / About you) backed by one
// react-hook-form form with per-step validation. Prefills from
// GET /api/profiles/me once on mount and saves through PATCH /api/profiles/me
// with completeOnboarding=true.
// ============================================================================

import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Loader2, Mic, MessagesSquare } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { VIEW_META } from "@/lib/navigation";
import { ApiClientError, apiRequest } from "@/lib/http";
import type { CandidateProfileDto, ProfileBundleDto } from "@/lib/services/profiles";
import { useAppStore } from "@/stores/app-store";
import { useAuthStore } from "@/stores/auth-store";
import { AppIcon } from "@/components/shared/icon-registry";
import { GlassCard } from "@/components/shared/glass-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

// Enum values mirror the server contract in UpsertProfileSchema
// (src/lib/services/profiles.ts).
const CURRENT_LEVELS = ["STUDENT", "JUNIOR", "MID", "SENIOR", "LEAD"] as const;
const TARGET_LEVELS = ["JUNIOR", "MID", "SENIOR", "LEAD", "PRINCIPAL"] as const;
const INTERVIEW_MODES = ["TEXT", "VOICE"] as const;

type CurrentLevelValue = (typeof CURRENT_LEVELS)[number];
type TargetLevelValue = (typeof TARGET_LEVELS)[number];
type InterviewModeValue = (typeof INTERVIEW_MODES)[number];
type WizardStep = 1 | 2 | 3;

const CURRENT_LEVEL_LABELS: Record<CurrentLevelValue, string> = {
  STUDENT: "Student",
  JUNIOR: "Junior",
  MID: "Mid-level",
  SENIOR: "Senior",
  LEAD: "Lead / Manager",
};

const TARGET_LEVEL_LABELS: Record<TargetLevelValue, string> = {
  JUNIOR: "Junior",
  MID: "Mid-level",
  SENIOR: "Senior",
  LEAD: "Lead / Manager",
  PRINCIPAL: "Principal",
};

const EXPERIENCE_MAX = 30;
const SUMMARY_MAX = 2000;

const ONBOARDING_FORM_SCHEMA = z.object({
  targetRole: z
    .string()
    .min(1, "Target role is required")
    .max(120, "Keep the target role under 120 characters"),
  experienceYears: z
    .number()
    .min(0, "Experience cannot be negative")
    .max(EXPERIENCE_MAX, `Experience must be ${EXPERIENCE_MAX} years or less`),
  currentLevel: z.enum(CURRENT_LEVELS, { message: "Select your current level" }),
  targetLevel: z.enum(TARGET_LEVELS).optional(),
  preferredInterviewMode: z.enum(INTERVIEW_MODES, { message: "Choose an interview mode" }),
  headline: z.string().max(120, "Keep the headline under 120 characters"),
  location: z.string().max(120, "Keep the location under 120 characters"),
  summary: z.string().max(SUMMARY_MAX, `Keep the summary under ${SUMMARY_MAX} characters`),
});

type OnboardingFormValues = z.infer<typeof ONBOARDING_FORM_SCHEMA>;

/** Fields validated per step; steps 1 and 2 gate the Continue button. */
const STEP_FIELDS: Record<1 | 2, Array<keyof OnboardingFormValues>> = {
  1: ["targetRole", "experienceYears"],
  2: ["currentLevel", "preferredInterviewMode"],
};

const WIZARD_STEPS: Array<{ title: string }> = [
  { title: "Goals" },
  { title: "Level" },
  { title: "About you" },
];

const STEP_MOTION = {
  initial: { opacity: 0, x: 20 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20 },
  transition: { duration: 0.2, ease: "easeOut" as const },
};

const PRIMARY_BUTTON_CLASS =
  "min-h-[44px] flex-1 bg-gradient-to-r from-violet-500 to-blue-500 text-white shadow-lg shadow-violet-500/25 hover:from-violet-400 hover:to-blue-400";

function toCurrentLevel(value: string | null): CurrentLevelValue | undefined {
  switch (value) {
    case "STUDENT":
    case "JUNIOR":
    case "MID":
    case "SENIOR":
    case "LEAD":
      return value;
    default:
      return undefined;
  }
}

function toTargetLevel(value: string | null): TargetLevelValue | undefined {
  switch (value) {
    case "JUNIOR":
    case "MID":
    case "SENIOR":
    case "LEAD":
    case "PRINCIPAL":
      return value;
    default:
      return undefined;
  }
}

export function OnboardingView() {
  const setView = useAppStore((s) => s.setView);
  const setUser = useAuthStore((s) => s.setUser);
  const dismissOnboarding = useAuthStore((s) => s.dismissOnboarding);
  const meta = VIEW_META.onboarding;

  const [step, setStep] = useState<WizardStep>(1);
  const [serverError, setServerError] = useState<string | null>(null);

  // While the pointer is over the button row, advancing from step 2 to step 3
  // mounts the type="submit" button at the same coordinates as the Continue
  // button it replaces. Automation frameworks and rapid double-clicks can
  // re-dispatch the pending click onto the newly mounted submit button and
  // save the form prematurely. A short cooldown on the submit button closes
  // that window; submitLockRef guards against duplicate PATCH requests.
  const [advanceCooldown, setAdvanceCooldown] = useState(false);
  const cooldownTimerRef = useRef<number | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
      }
    };
  }, []);

  const {
    control,
    register,
    trigger,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isValidating },
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(ONBOARDING_FORM_SCHEMA),
    defaultValues: {
      targetRole: "",
      experienceYears: 0,
      currentLevel: undefined,
      targetLevel: undefined,
      preferredInterviewMode: "TEXT",
      headline: "",
      location: "",
      summary: "",
    },
  });

  // Prefill from the existing candidate profile, once on mount only, so the
  // fetch never fights the user while they are typing.
  useEffect(() => {
    if (useAuthStore.getState().status !== "authenticated") return;
    let active = true;
    void (async () => {
      try {
        const { profile } = await apiRequest<{ profile: CandidateProfileDto | null }>({
          url: "/api/profiles/me",
          method: "GET",
        });
        if (!active) return;
        reset({
          targetRole: profile?.targetRole ?? "",
          experienceYears: profile?.experienceYears ?? 0,
          currentLevel: toCurrentLevel(profile?.currentLevel ?? null),
          targetLevel: toTargetLevel(profile?.targetLevel ?? null),
          preferredInterviewMode: profile?.preferredInterviewMode === "VOICE" ? "VOICE" : "TEXT",
          headline: profile?.headline ?? "",
          location: profile?.location ?? "",
          summary: profile?.summary ?? "",
        });
      } catch {
        // Prefill is best-effort; the form keeps its defaults on failure.
      }
    })();
    return () => {
      active = false;
    };
  }, [reset]);

  const goNext = async () => {
    const valid = await trigger(STEP_FIELDS[step === 1 ? 1 : 2]);
    if (!valid) return;
    const enteringFinalStep = step === 2;
    setStep((current) => (current === 1 ? 2 : 3));
    if (enteringFinalStep) {
      setAdvanceCooldown(true);
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
      }
      cooldownTimerRef.current = window.setTimeout(() => {
        setAdvanceCooldown(false);
        cooldownTimerRef.current = null;
      }, 500);
    }
  };

  const goBack = () => {
    setStep((current) => (current === 2 ? 1 : 2));
  };

  const handleSkip = () => {
    dismissOnboarding();
    setView("dashboard");
  };

  const onSubmit = async (values: OnboardingFormValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setServerError(null);
    try {
      const result = await apiRequest<ProfileBundleDto>({
        url: "/api/profiles/me",
        method: "PATCH",
        data: { ...values, completeOnboarding: true },
      });
      setUser(result.user);
      toast({
        title: "Profile saved",
        description: "Your cockpit is ready — explore the dashboard.",
      });
      setView("dashboard");
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : "Could not save your profile. Please try again.";
      setServerError(message);
      toast({ title: "Save failed", description: message, variant: "destructive" });
    } finally {
      submitLockRef.current = false;
    }
  };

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

      {serverError ? (
        <Alert variant="destructive" className="mt-6 border-rose-400/30 bg-rose-500/[0.08]">
          <AlertCircle className="size-4" />
          <AlertTitle>Save failed</AlertTitle>
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <ol className={cn("flex items-center justify-center gap-2", serverError ? "mt-5" : "mt-6")}>
        {WIZARD_STEPS.map((wizardStep, index) => {
          const stepNumber = index + 1;
          const isComplete = stepNumber < step;
          const isCurrent = stepNumber === step;
          return (
            <li key={wizardStep.title} aria-current={isCurrent ? "step" : undefined}>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                  isComplete && "border-violet-400/30 bg-violet-500/10 text-violet-200",
                  isCurrent && "border-white/20 bg-white/[0.06] text-slate-100",
                  !isComplete && !isCurrent && "border-white/10 bg-white/[0.03] text-slate-500"
                )}
              >
                {isComplete ? (
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                ) : (
                  <span aria-hidden="true" className="font-mono">
                    {stepNumber}
                  </span>
                )}
                {wizardStep.title}
              </span>
            </li>
          );
        })}
      </ol>

      <form className="mt-6" noValidate onSubmit={handleSubmit(onSubmit)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} {...STEP_MOTION}>
            {step === 1 ? (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="onboarding-target-role">Target role</Label>
                  <Input
                    id="onboarding-target-role"
                    type="text"
                    placeholder="e.g. Backend Engineer"
                    aria-invalid={errors.targetRole ? true : undefined}
                    aria-describedby={
                      errors.targetRole ? "onboarding-target-role-error" : undefined
                    }
                    {...register("targetRole")}
                  />
                  {errors.targetRole ? (
                    <p id="onboarding-target-role-error" className="text-xs text-rose-400">
                      {errors.targetRole.message}
                    </p>
                  ) : null}
                </div>
                <Controller
                  control={control}
                  name="experienceYears"
                  render={({ field }) => (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="onboarding-experience">Years of experience</Label>
                        <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-xs text-slate-300">
                          {field.value} yrs
                        </span>
                      </div>
                      <Slider
                        id="onboarding-experience"
                        min={0}
                        max={EXPERIENCE_MAX}
                        step={1}
                        value={[field.value]}
                        onValueChange={(values: number[]) => field.onChange(values[0] ?? 0)}
                        onBlur={field.onBlur}
                        aria-invalid={errors.experienceYears ? true : undefined}
                        aria-describedby={
                          errors.experienceYears ? "onboarding-experience-error" : undefined
                        }
                      />
                      {errors.experienceYears ? (
                        <p id="onboarding-experience-error" className="text-xs text-rose-400">
                          {errors.experienceYears.message}
                        </p>
                      ) : null}
                    </div>
                  )}
                />
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-5">
                <Controller
                  control={control}
                  name="currentLevel"
                  render={({ field }) => (
                    <div className="space-y-2">
                      <Label htmlFor="onboarding-current-level">Current level</Label>
                      <Select
                        value={field.value}
                        onValueChange={(value: string) => field.onChange(value as CurrentLevelValue)}
                      >
                        <SelectTrigger
                          id="onboarding-current-level"
                          className="w-full"
                          aria-invalid={errors.currentLevel ? true : undefined}
                          aria-describedby={
                            errors.currentLevel ? "onboarding-current-level-error" : undefined
                          }
                        >
                          <SelectValue placeholder="Select your level" />
                        </SelectTrigger>
                        <SelectContent>
                          {CURRENT_LEVELS.map((level) => (
                            <SelectItem key={level} value={level}>
                              {CURRENT_LEVEL_LABELS[level]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {errors.currentLevel ? (
                        <p id="onboarding-current-level-error" className="text-xs text-rose-400">
                          {errors.currentLevel.message}
                        </p>
                      ) : null}
                    </div>
                  )}
                />
                <Controller
                  control={control}
                  name="targetLevel"
                  render={({ field }) => (
                    <div className="space-y-2">
                      <Label htmlFor="onboarding-target-level">Target level (optional)</Label>
                      <Select
                        value={field.value}
                        onValueChange={(value: string) => field.onChange(value as TargetLevelValue)}
                      >
                        <SelectTrigger id="onboarding-target-level" className="w-full">
                          <SelectValue placeholder="Select a target level" />
                        </SelectTrigger>
                        <SelectContent>
                          {TARGET_LEVELS.map((level) => (
                            <SelectItem key={level} value={level}>
                              {TARGET_LEVEL_LABELS[level]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                />
                <Controller
                  control={control}
                  name="preferredInterviewMode"
                  render={({ field }) => (
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-medium text-slate-200">
                        Preferred interview mode
                      </legend>
                      <RadioGroup
                        value={field.value}
                        onValueChange={(value: string) =>
                          field.onChange(value as InterviewModeValue)
                        }
                        onBlur={field.onBlur}
                        className="grid grid-cols-2 gap-3"
                      >
                        <Label
                          htmlFor="onboarding-mode-text"
                          className="min-h-[44px] cursor-pointer items-center justify-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 font-normal has-[button[data-state=checked]]:border-violet-400/40 has-[button[data-state=checked]]:bg-violet-500/10"
                        >
                          <RadioGroupItem value="TEXT" id="onboarding-mode-text" />
                          <MessagesSquare aria-hidden="true" className="size-4 text-violet-300" />
                          <span className="text-sm text-slate-300">Text</span>
                        </Label>
                        <Label
                          htmlFor="onboarding-mode-voice"
                          className="min-h-[44px] cursor-pointer items-center justify-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 font-normal has-[button[data-state=checked]]:border-violet-400/40 has-[button[data-state=checked]]:bg-violet-500/10"
                        >
                          <RadioGroupItem value="VOICE" id="onboarding-mode-voice" />
                          <Mic aria-hidden="true" className="size-4 text-violet-300" />
                          <span className="text-sm text-slate-300">Voice</span>
                        </Label>
                      </RadioGroup>
                      {errors.preferredInterviewMode ? (
                        <p id="onboarding-mode-error" className="text-xs text-rose-400">
                          {errors.preferredInterviewMode.message}
                        </p>
                      ) : null}
                    </fieldset>
                  )}
                />
              </div>
            ) : null}

            {step === 3 ? (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="onboarding-headline">Headline (optional)</Label>
                  <Input
                    id="onboarding-headline"
                    type="text"
                    placeholder="Distributed systems engineer"
                    aria-invalid={errors.headline ? true : undefined}
                    aria-describedby={errors.headline ? "onboarding-headline-error" : undefined}
                    {...register("headline")}
                  />
                  {errors.headline ? (
                    <p id="onboarding-headline-error" className="text-xs text-rose-400">
                      {errors.headline.message}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="onboarding-location">Location (optional)</Label>
                  <Input
                    id="onboarding-location"
                    type="text"
                    placeholder="Bengaluru, India"
                    aria-invalid={errors.location ? true : undefined}
                    aria-describedby={errors.location ? "onboarding-location-error" : undefined}
                    {...register("location")}
                  />
                  {errors.location ? (
                    <p id="onboarding-location-error" className="text-xs text-rose-400">
                      {errors.location.message}
                    </p>
                  ) : null}
                </div>
                <Controller
                  control={control}
                  name="summary"
                  render={({ field }) => (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="onboarding-summary">Summary (optional)</Label>
                        <span className="font-mono text-[11px] text-slate-500">
                          {field.value.length} / {SUMMARY_MAX}
                        </span>
                      </div>
                      <Textarea
                        id="onboarding-summary"
                        placeholder="A short professional summary shown alongside your profile."
                        aria-invalid={errors.summary ? true : undefined}
                        aria-describedby={errors.summary ? "onboarding-summary-error" : undefined}
                        {...field}
                      />
                      {errors.summary ? (
                        <p id="onboarding-summary-error" className="text-xs text-rose-400">
                          {errors.summary.message}
                        </p>
                      ) : null}
                    </div>
                  )}
                />
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>

        <div className="mt-6 flex items-center gap-3">
          {step > 1 ? (
            <Button type="button" variant="ghost" className="min-h-[44px]" onClick={goBack}>
              Back
            </Button>
          ) : null}
          {step < 3 ? (
            <Button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              onClick={() => void goNext()}
              disabled={isValidating}
            >
              {isValidating ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              Continue
            </Button>
          ) : (
            <Button
              type="submit"
              className={PRIMARY_BUTTON_CLASS}
              disabled={isSubmitting || advanceCooldown}
            >
              {isSubmitting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              Save &amp; finish
            </Button>
          )}
        </div>
      </form>

      <div className="mt-4 text-center">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-slate-400 hover:text-slate-200"
          onClick={handleSkip}
        >
          Skip for now
        </Button>
        <p className="text-xs text-slate-500">
          You can finish setup anytime from the sidebar.
        </p>
      </div>
    </GlassCard>
  );
}
