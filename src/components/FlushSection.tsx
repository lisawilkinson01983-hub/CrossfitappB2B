import type { ReactNode } from "react";

/**
 * The flush counterpart to SectionCard — a labelled block that sits directly
 * on the page's own surface with just a divider below it, instead of its own
 * rounded card with a border and shadow. Same title/action API as SectionCard
 * so a call site can switch between the two freely.
 */
export function FlushSection({
  title,
  action,
  children,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-b-2 border-b2b-purple/10 px-4 py-5">
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between">
          {title && (
            <h2 className="text-xs font-semibold uppercase tracking-wider text-b2b-ink/50">{title}</h2>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
