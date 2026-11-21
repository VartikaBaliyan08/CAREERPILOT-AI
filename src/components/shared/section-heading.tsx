// ============================================================================
// CareerPilot AI — Section Heading
// ============================================================================
// Eyebrow + title + description block with an optional right-side action
// slot, used to open every dashboard section.
// ============================================================================

import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "mb-5 flex flex-wrap items-end justify-between gap-3",
        className
      )}
    >
      <div className="space-y-1.5">
        {eyebrow ? (
          <p className="text-[11px] uppercase tracking-widest text-slate-500">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="text-lg font-semibold tracking-tight text-slate-100 md:text-xl">
          {title}
        </h2>
        {description ? (
          <p className="text-sm text-slate-400">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </div>
  );
}
