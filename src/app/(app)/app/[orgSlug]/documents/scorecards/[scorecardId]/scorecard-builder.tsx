"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { publishScorecard } from "@/app/(app)/scorecards-actions";
import {
  keyFromLabel,
  type Criterion,
  type CriterionType,
  type Definition,
} from "@/lib/scorecards/definition";
import { cn } from "@/lib/utils";

type DraftCriterion = Criterion & { uid: number; published: boolean };
type DraftSection = { uid: number; title: string; criteria: DraftCriterion[] };

type Initial = {
  name: string;
  description: string;
  passThreshold: number;
  definition: Definition;
};

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

export function ScorecardBuilder({
  orgId,
  scorecardId,
  canEdit,
  archived,
  isDefault,
  initial,
  versions,
  currentVersion,
}: {
  orgId: string;
  scorecardId: string;
  canEdit: boolean;
  archived: boolean;
  isDefault: boolean;
  initial: Initial;
  versions: { version: number; createdAt: string }[];
  currentVersion: number;
}) {
  const router = useRouter();
  const uid = useRef(0);
  const next = () => ++uid.current;
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [pass, setPass] = useState(String(initial.passThreshold));
  const [sections, setSections] = useState<DraftSection[]>(() =>
    initial.definition.sections.map((s) => ({
      uid: next(),
      title: s.title,
      criteria: s.criteria.map((c) => ({ ...c, uid: next(), published: true })),
    })),
  );
  const [issues, setIssues] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();

  const total = useMemo(
    () =>
      sections.reduce(
        (sum, s) =>
          sum + s.criteria.reduce((a, c) => a + (Number(c.points) || 0), 0),
        0,
      ),
    [sections],
  );
  const criticalCount = sections.reduce(
    (n, s) => n + s.criteria.filter((c) => c.critical).length,
    0,
  );

  function update(fn: (draft: DraftSection[]) => DraftSection[]) {
    setSections((prev) => fn(prev));
    setDirty(true);
  }
  const takenKeys = (except?: number) =>
    sections.flatMap((s) =>
      s.criteria.filter((c) => c.uid !== except).map((c) => c.key),
    );

  function setCriterion(
    sectionUid: number,
    critUid: number,
    patch: Partial<Criterion>,
  ) {
    update((prev) =>
      prev.map((s) =>
        s.uid !== sectionUid
          ? s
          : {
              ...s,
              criteria: s.criteria.map((c) => {
                if (c.uid !== critUid) return c;
                const merged = { ...c, ...patch };
                // New criteria take their key from the label; published keys never change.
                if (patch.label !== undefined && !c.published)
                  merged.key = keyFromLabel(patch.label, takenKeys(critUid));
                return merged;
              }),
            },
      ),
    );
  }

  function addCriterion(sectionUid: number) {
    update((prev) =>
      prev.map((s) =>
        s.uid !== sectionUid
          ? s
          : {
              ...s,
              criteria: [
                ...s.criteria,
                {
                  uid: next(),
                  published: false,
                  key: keyFromLabel("New criterion", takenKeys()),
                  label: "New criterion",
                  guidance: "",
                  points: 5,
                  type: "yes_no",
                  critical: false,
                  allow_na: false,
                },
              ],
            },
      ),
    );
  }

  function save() {
    setIssues([]);
    start(async () => {
      const res = await publishScorecard(orgId, scorecardId, {
        name,
        description,
        passThreshold: Number(pass),
        definition: {
          sections: sections.map((s) => ({
            title: s.title,
            criteria: s.criteria.map((c) => ({
              key: c.key,
              label: c.label,
              guidance: c.guidance,
              points: c.points,
              type: c.type,
              critical: c.critical,
              allow_na: c.allow_na,
            })),
          })),
        },
      });
      if (!res.ok) {
        setIssues("issues" in res && res.issues ? res.issues : [res.message]);
        toast.error(res.message);
        return;
      }
      toast.success(`Saved as version ${res.version}.`);
      setSections((prev) =>
        prev.map((s) => ({
          ...s,
          criteria: s.criteria.map((c) => ({ ...c, published: true })),
        })),
      );
      setDirty(false);
      router.refresh();
    });
  }

  const ro = !canEdit;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{ro ? name : "Scorecard"}</CardTitle>
            {isDefault && <Badge variant="secondary">Default</Badge>}
            {archived && <Badge variant="outline">Archived</Badge>}
            <Badge variant="outline">Version {currentVersion}</Badge>
          </div>
          <CardDescription>
            {ro
              ? archived
                ? "Restore this scorecard to edit it."
                : "Only owners, admins and QA leads can edit scorecards."
              : "Saving publishes a new version. Calls already scored keep the version they were graded with."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-[1fr_160px]">
          {!ro && (
            <div className="grid gap-2">
              <Label htmlFor="sc-name">Name</Label>
              <Input
                id="sc-name"
                value={name}
                maxLength={80}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
          )}
          <div className={cn("grid gap-2", ro && "sm:col-span-2")}>
            <Label htmlFor="sc-pass">Pass mark (%)</Label>
            <Input
              id="sc-pass"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={pass}
              disabled={ro}
              onChange={(e) => {
                setPass(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="sc-desc">Description</Label>
            <Textarea
              id="sc-desc"
              value={description}
              maxLength={500}
              disabled={ro}
              placeholder="Which calls this scorecard is for."
              onChange={(e) => {
                setDescription(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <p className="text-muted-foreground text-sm sm:col-span-2">
            {total} points in total
            {criticalCount > 0 &&
              ` · ${criticalCount} critical ${criticalCount === 1 ? "criterion" : "criteria"}: missing one scores the whole call 0 and raises an alert`}
            .
          </p>
        </CardContent>
      </Card>

      {sections.map((s, si) => (
        <Card key={s.uid}>
          <CardHeader className="gap-3">
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Section ${si + 1} title`}
                value={s.title}
                maxLength={80}
                disabled={ro}
                className="font-medium"
                onChange={(e) =>
                  update((prev) =>
                    prev.map((x) =>
                      x.uid === s.uid ? { ...x, title: e.target.value } : x,
                    ),
                  )
                }
              />
              {!ro && (
                <>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Move section up"
                    disabled={si === 0}
                    onClick={() => update((prev) => move(prev, si, si - 1))}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Move section down"
                    disabled={si === sections.length - 1}
                    onClick={() => update((prev) => move(prev, si, si + 1))}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete section"
                    disabled={sections.length === 1}
                    onClick={() =>
                      update((prev) => prev.filter((x) => x.uid !== s.uid))
                    }
                  >
                    <Trash2 />
                  </Button>
                </>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {s.criteria.map((c, ci) => (
              <fieldset
                key={c.uid}
                className="grid gap-3 rounded-lg border p-3"
                disabled={ro}
              >
                <legend className="sr-only">Criterion {ci + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-[1fr_88px_140px]">
                  <div className="grid gap-1.5">
                    <Label htmlFor={`c-${c.uid}-label`}>Criterion</Label>
                    <Input
                      id={`c-${c.uid}-label`}
                      value={c.label}
                      maxLength={120}
                      onChange={(e) =>
                        setCriterion(s.uid, c.uid, { label: e.target.value })
                      }
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={`c-${c.uid}-points`}>Points</Label>
                    <Input
                      id={`c-${c.uid}-points`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={100}
                      value={c.points}
                      onChange={(e) =>
                        setCriterion(s.uid, c.uid, {
                          points: e.target.value as unknown as number,
                        })
                      }
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={`c-${c.uid}-type`}>Scoring</Label>
                    <select
                      id={`c-${c.uid}-type`}
                      value={c.type}
                      onChange={(e) =>
                        setCriterion(s.uid, c.uid, {
                          type: e.target.value as CriterionType,
                        })
                      }
                      className="border-input bg-card h-9 rounded-md border px-2 text-sm"
                    >
                      <option value="yes_no">Yes / no</option>
                      <option value="scale">Partial credit</option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`c-${c.uid}-guidance`}>
                    What good looks like
                  </Label>
                  <Textarea
                    id={`c-${c.uid}-guidance`}
                    value={c.guidance}
                    maxLength={1000}
                    placeholder="Tell the grader exactly what earns the points, and when the criterion does not apply."
                    onChange={(e) =>
                      setCriterion(s.uid, c.uid, { guidance: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={c.critical}
                      onChange={(e) =>
                        setCriterion(s.uid, c.uid, {
                          critical: e.target.checked,
                        })
                      }
                    />
                    Critical (auto-fail)
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={c.allow_na}
                      onChange={(e) =>
                        setCriterion(s.uid, c.uid, {
                          allow_na: e.target.checked,
                        })
                      }
                    />
                    Can be &ldquo;not applicable&rdquo;
                  </label>
                  {!ro && (
                    <div className="ml-auto flex gap-1">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Move criterion up"
                        disabled={ci === 0}
                        onClick={() =>
                          update((prev) =>
                            prev.map((x) =>
                              x.uid === s.uid
                                ? { ...x, criteria: move(x.criteria, ci, ci - 1) }
                                : x,
                            ),
                          )
                        }
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Move criterion down"
                        disabled={ci === s.criteria.length - 1}
                        onClick={() =>
                          update((prev) =>
                            prev.map((x) =>
                              x.uid === s.uid
                                ? { ...x, criteria: move(x.criteria, ci, ci + 1) }
                                : x,
                            ),
                          )
                        }
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Delete criterion"
                        disabled={s.criteria.length === 1}
                        onClick={() =>
                          update((prev) =>
                            prev.map((x) =>
                              x.uid === s.uid
                                ? {
                                    ...x,
                                    criteria: x.criteria.filter(
                                      (y) => y.uid !== c.uid,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </div>
              </fieldset>
            ))}
            {!ro && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => addCriterion(s.uid)}
              >
                <Plus /> Add criterion
              </Button>
            )}
          </CardContent>
        </Card>
      ))}

      {!ro && (
        <div className="bg-background/95 sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t py-3">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              update((prev) => [
                ...prev,
                {
                  uid: next(),
                  title: `Section ${prev.length + 1}`,
                  criteria: [
                    {
                      uid: next(),
                      published: false,
                      key: keyFromLabel("New criterion", takenKeys()),
                      label: "New criterion",
                      guidance: "",
                      points: 5,
                      type: "yes_no",
                      critical: false,
                      allow_na: false,
                    },
                  ],
                },
              ])
            }
          >
            <Plus /> Add section
          </Button>
          <Button type="button" onClick={save} disabled={pending || !dirty}>
            {pending ? "Saving…" : `Save as version ${currentVersion + 1}`}
          </Button>
          {issues.length > 0 && (
            <ul className="text-destructive w-full list-disc pl-5 text-sm" role="alert">
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {versions.length > 1 && (
        <p className="text-muted-foreground text-xs">
          History:{" "}
          {versions
            .map(
              (v) =>
                `v${v.version} (${new Date(v.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`,
            )
            .join(", ")}
        </p>
      )}
    </div>
  );
}
