import type { RadioCard } from "@/components/RadioCards";

/** What a student can pick when they report a question. The database checks the same list. */
export const REPORT_REASONS: RadioCard[] = [
  { value: "wrong_answer", label: "Wrong answer", note: "Answer or solution" },
  { value: "typo", label: "Typo", note: "Words or math" },
  { value: "picture", label: "Picture", note: "Missing or unclear" },
  { value: "other", label: "Something else", note: "Tell us below" },
];

/** The database's limit too. */
export const NOTE_LIMIT = 500;
