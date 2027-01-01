"use client";

import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Dropdown } from "@/components/Dropdown";
import { saveAmcSwitch } from "@/lib/team-actions";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
// Every month has these, so any pair is a real date.
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

/** When students in divisions like Alpha move from AMC 10 to AMC 12. */
export function SwitchDateForm({ month, day }: { month: number; day: number }) {
  const [pickedMonth, setMonth] = useState(String(month));
  const [pickedDay, setDay] = useState(String(day));
  return (
    <AuthForm action={saveAmcSwitch} button="Save date">
      {() => (
        <div className="grid grid-cols-2 gap-3">
          <Dropdown label="Month" name="month" value={pickedMonth} onPick={setMonth}>
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </Dropdown>
          <Dropdown label="Day" name="day" value={pickedDay} onPick={setDay}>
            {DAYS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Dropdown>
        </div>
      )}
    </AuthForm>
  );
}
