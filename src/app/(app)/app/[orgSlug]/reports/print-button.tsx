"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog; "Save as PDF" there gives the briefing as a PDF. */
export function PrintButton() {
  return (
    <Button size="sm" onClick={() => window.print()}>
      <Printer /> Print briefing
    </Button>
  );
}
