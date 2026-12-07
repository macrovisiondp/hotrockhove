"use client";

import { useState, type ReactNode } from "react";

/**
 * Email design choice on the campaign screen: the site's standard design, or a pasted HTML file.
 * Both panels stay in the form (hidden, not removed) so nothing typed is lost when switching.
 */
export function FormatSwitch({ initial, standard, html }: { initial: "standard" | "html"; standard: ReactNode; html: ReactNode }) {
  const [format, setFormat] = useState(initial);
  const option = (value: "standard" | "html", title: string, hint: string) => (
    <label
      className={`flex flex-1 cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm ${format === value ? "border-[#1c1b19] bg-[#faf8f5]" : "border-[#e2ddd5]"}`}
    >
      <input type="radio" name="format" value={value} checked={format === value} onChange={() => setFormat(value)} className="mt-0.5 h-4 w-4 accent-[#1c1b19]" />
      <span>
        <span className="font-medium">{title}</span>
        <span className="block text-xs text-[#78736b]">{hint}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Email design</legend>
        <div className="flex flex-col gap-2 sm:flex-row">
          {option("standard", "Standard design", "Type the text; the logo, button and footer are added for you.")}
          {option("html", "My own HTML", "Paste a finished HTML email file and it goes out as designed.")}
        </div>
      </fieldset>
      <div hidden={format !== "standard"} className="space-y-4">
        {standard}
      </div>
      <div hidden={format !== "html"} className="space-y-4">
        {html}
      </div>
    </div>
  );
}
