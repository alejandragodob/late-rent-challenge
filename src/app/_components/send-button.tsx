"use client";

import { useState } from "react";
import { Check, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Send through Gmail, then say it went out. "Send message" opens a Gmail draft with the
 * tenant's address, a subject and the message as edited; nothing is logged yet, because
 * the person may still close the draft. Once it's sent they press "Yes, it's sent", and
 * only then the team sees it (and the 7-day guard starts). "Sent it another way?" covers
 * a phone call or a letter. A Gmail API send would make the second step automatic.
 */
export function SendButton(props: { me: string; to: string; subject: string; variant?: "default" | "outline"; label?: string }) {
  const { me, to, subject, variant = "default", label = "Send message" } = props;
  const [step, setStep] = useState<"write" | "confirm">("write");

  if (step === "confirm") {
    return (
      <span className="flex items-center gap-2" role="group" aria-label="Did the message go out?">
        <span className="mr-1 text-sm text-foreground">Did it go out?</span>
        <Button type="button" variant="ghost" onClick={() => setStep("write")}>
          Not yet
        </Button>
        {/* The only button that records anything. */}
        <Button type="submit" name="by" value={me} autoFocus>
          <Check /> Yes, it&apos;s sent
        </Button>
      </span>
    );
  }

  return (
    <span className="flex items-center gap-2">
      <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => setStep("confirm")}>
        Sent it another way?
      </Button>
      <Button
        type="button"
        variant={variant}
        onClick={(e) => {
          const note = e.currentTarget.form?.elements.namedItem("note") as HTMLTextAreaElement | null;
          const url = new URL("https://mail.google.com/mail/");
          url.searchParams.set("view", "cm");
          url.searchParams.set("fs", "1");
          url.searchParams.set("to", to);
          url.searchParams.set("su", subject);
          url.searchParams.set("body", note?.value ?? "");
          window.open(url, "_blank", "noopener");
          setStep("confirm");
        }}
      >
        <Mail /> {label}
      </Button>
    </span>
  );
}
