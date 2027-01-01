import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { getDivisions, requireEditor } from "@/lib/account";
import { getTeam, type TeamPerson } from "@/lib/team";
import { replaceInviteCode, setCoach, setJoining, setRemoved } from "@/lib/team-actions";
import { ActionButton } from "./ActionButton";
import { CopyButton } from "./CopyButton";
import { SwitchDateForm } from "./SwitchDateForm";

export const metadata: Metadata = { title: "Team" };

// For coaches and site admins: the invite code, and who is on the team.
export default function TeamPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Team</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Team />
      </Suspense>
      <TextLink href="/me">Back to Me</TextLink>
    </div>
  );
}

async function Team() {
  const { userId, team } = await requireEditor();
  const [{ code, isOpen, members, removed, amcSwitch }, amcLevels] = await Promise.all([
    getTeam(team.id),
    getDivisions("amc"),
  ]);
  return (
    <>
      <p className="text-muted">{team.name}</p>

      <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
        <h2 className="text-lg font-semibold">Invite code</h2>
        <div className="flex flex-wrap items-center gap-3">
          {/* select-all: one tap selects the whole code. */}
          <span className={`font-mono text-2xl tracking-widest select-all ${isOpen ? "" : "text-muted line-through"}`}>
            {code}
          </span>
          {/* The key clears "Copied" when the code changes. */}
          {isOpen && <CopyButton key={code} text={code} />}
        </div>
        <p className="text-muted">
          {isOpen
            ? "Joining is open. Anyone with this code can make an account and join as a student."
            : "Joining is closed. This code won't work until you open joining again."}
        </p>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            label="Replace code"
            action={replaceInviteCode}
            confirm="You'll get a new code, and the old one stops working right away. People already on the team stay."
          />
          <ActionButton
            key={String(isOpen)}
            label={isOpen ? "Close joining" : "Open joining"}
            action={setJoining.bind(null, !isOpen)}
          />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Members ({members.length})</h2>
        <ul className="flex flex-col gap-2">
          {members.map((person) => (
            <li key={person.user_id} className="rounded-lg border border-line bg-surface">
              {person.user_id === userId ? (
                <div className="px-4 py-3">
                  <PersonName person={person} isYou />
                </div>
              ) : (
                <MemberControls person={person} />
              )}
            </li>
          ))}
        </ul>
      </section>

      {amcLevels.length > 0 && amcSwitch.divisions.length > 0 && (
        <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="text-lg font-semibold">AMC level change</h2>
          <p className="text-muted">
            On this day each season, {amcSwitch.divisions.join(" and ")} students move up from AMC 10
            to AMC 12, unless they picked a level themselves.
          </p>
          <SwitchDateForm month={amcSwitch.month} day={amcSwitch.day} />
        </section>
      )}

      {removed.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Removed ({removed.length})</h2>
          <p className="text-muted">
            They can&apos;t use the app or rejoin with a code. Their scores are kept.
          </p>
          <ul className="flex flex-col gap-2">
            {removed.map((person) => (
              <li
                key={person.user_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-4 py-3"
              >
                <PersonName person={person} />
                <ActionButton label="Restore" action={setRemoved.bind(null, person.user_id, false)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Tap a person to see the buttons. That keeps a long team list short on a phone. */
function MemberControls({ person }: { person: TeamPerson }) {
  const name = person.profile.display_name;
  const isCoach = person.role === "coach";
  return (
    <details>
      <summary className="cursor-pointer px-4 py-3">
        {/* inline-block keeps the name beside the browser's little triangle. */}
        <div className="inline-block max-w-[90%] align-top">
          <PersonName person={person} />
        </div>
      </summary>
      <div className="flex flex-wrap gap-2 px-4 pb-4">
        <ActionButton
          key={person.role}
          label={isCoach ? "Make student" : "Make coach"}
          action={setCoach.bind(null, person.user_id, !isCoach)}
          confirm={
            isCoach
              ? `${name} will no longer be able to manage the team or its questions.`
              : `${name} will see every student's topics and mock test scores and all the answer keys, and can change questions, the code and members.`
          }
        />
        <ActionButton
          label="Remove"
          action={setRemoved.bind(null, person.user_id, true)}
          confirm={`${name} won't be able to use the app or rejoin with a code. Their scores are kept, and you can restore them later.`}
        />
      </div>
    </details>
  );
}

function PersonName({ person, isYou = false }: { person: TeamPerson; isYou?: boolean }) {
  return (
    <div className="min-w-0 wrap-anywhere">
      <p className="font-semibold">
        {person.profile.display_name}
        {isYou && " (you)"}
      </p>
      <p className="text-sm text-muted">
        {person.role === "coach" ? "Coach" : "Student"}
        {person.profile.division && ` · ${person.profile.division.name}`}
      </p>
    </div>
  );
}
