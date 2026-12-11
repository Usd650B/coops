"use client";

import { useEffect, useRef, useTransition } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logReportExport } from "@/app/(app)/calls-actions";

/**
 * Prints the report; the browser's print dialog also saves it as a PDF. Every print is
 * recorded in the call's history, including one started from the browser's menu or Ctrl+P.
 */
export function PrintReportButton({ callId }: { callId: string }) {
  const [pending, start] = useTransition();
  const logged = useRef(false);

  useEffect(() => {
    const onBeforePrint = () => {
      if (logged.current) {
        logged.current = false;
        return;
      }
      void logReportExport(callId);
    };
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, [callId]);

  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await logReportExport(callId);
          logged.current = true;
          window.print();
        })
      }
    >
      <Printer /> {pending ? "Preparing…" : "Print or save as PDF"}
    </Button>
  );
}
