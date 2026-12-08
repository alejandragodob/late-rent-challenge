"use client";

import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Send through Gmail: opens a Gmail draft with the tenant's address, a subject and the
 * message from the form (as edited), and logs it in the same click, so nobody can forget
 * to tick it. A full Gmail API send would replace the draft step once Rumli's Google
 * Workspace is connected.
 */
export function SendButton(props: { me: string; to: string; subject: string; variant?: "default" | "outline"; label?: string }) {
  const { me, to, subject, variant = "default", label = "Send message" } = props;
  return (
    <Button
      name="by"
      value={me}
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
      }}
    >
      <Mail /> {label}
    </Button>
  );
}
