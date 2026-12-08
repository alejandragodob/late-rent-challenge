import { cn } from "@/lib/utils";

/** The team's photos (demo portraits from Unsplash, see public/photos/CREDITS.txt). */
const PICTURES: Record<string, string> = {
  Sarah: "/photos/sarah.jpg",
  Jonas: "/photos/jonas.jpg",
};

/** A person's picture, so it's obvious at a glance who owns a tenant or wrote to them. */
export function Avatar({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  const src = PICTURES[name];
  const style = { width: size, height: size };
  if (!src) {
    return (
      <span
        style={style}
        className={cn("grid shrink-0 place-items-center rounded-full bg-muted text-[10px] text-foreground", className)}
      >
        {name[0]}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- small local photos
  return <img src={src} alt={name} style={style} className={cn("shrink-0 rounded-full object-cover", className)} />;
}
