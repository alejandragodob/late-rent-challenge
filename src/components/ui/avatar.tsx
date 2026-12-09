import { cn } from "@/lib/utils";

/** The team's photos (demo portraits from Unsplash, see public/photos/CREDITS.txt). */
const PICTURES: Record<string, string> = {
  Sarah: "/photos/sarah.jpg",
  Jonas: "/photos/jonas.jpg",
};

/** A person's picture. `online` adds the green ring used for presence. */
export function Avatar(props: { name: string; size?: number; className?: string; online?: boolean }) {
  const { name, size = 28, className, online } = props;
  const src = PICTURES[name];
  const style = { width: size, height: size };
  const ring = online ? "ring-2 ring-ok-dot ring-offset-2 ring-offset-surface" : "";
  if (!src) {
    return (
      <span style={style} className={cn("grid shrink-0 place-items-center rounded-full bg-peer text-xs font-medium text-peer-ink", ring, className)} aria-hidden>
        {name[0]}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- small local photos
  return <img src={src} alt="" style={style} className={cn("shrink-0 rounded-full object-cover", ring, className)} />;
}
