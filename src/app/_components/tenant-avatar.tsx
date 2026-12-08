import { cn } from "@/lib/utils";

/** A tenant's photo (demo portraits from Unsplash, see public/photos/CREDITS.txt). */
export function TenantAvatar(props: { id: string; name: string; size?: number; className?: string; children?: React.ReactNode }) {
  const { id, name, size = 32, className, children } = props;
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small local photos */}
      <img src={`/photos/tenants/${id}.jpg`} alt={name} className="size-full rounded-full object-cover" />
      {children}
    </span>
  );
}

/** A transfer whose sender we can't tell: no name, no picture. */
export function UnknownSender({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.max(11, size * 0.42) }}
      className={cn("grid shrink-0 place-items-center rounded-full border border-dashed border-border text-muted-foreground", className)}
    >
      ?
    </span>
  );
}
