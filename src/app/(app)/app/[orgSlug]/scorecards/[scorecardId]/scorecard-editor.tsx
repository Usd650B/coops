"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { publishScorecard } from "@/app/(app)/scorecards-actions";
import {
  AREA_LABELS,
  CRITICAL_RULE_LABELS,
  CRITICAL_RULES,
  PERFORMANCE_AREAS,
  keyFromLabel,
  type Criterion,
  type CriterionType,
  type CriticalRule,
  type Definition,
  type PerformanceArea,
} from "@/lib/scorecards/definition";
import { cn } from "@/lib/utils";
import { ScorecardPreview, type PreviewRule } from "./scorecard-preview";

type DraftCriterion = Omit<Criterion, "points"> & {
  /** Kept as typed while editing; checked when publishing. */
  points: number | string;
  uid: number;
  /** Published keys never change, so past results stay comparable. */
  published: boolean;
};
type DraftSection = {
  uid: number;
  title: string;
  area: PerformanceArea | null;
  criteria: DraftCriterion[];
};

type Tab = "criteria" | "preview" | "scope" | "versions";

const CRITICAL_RULE_HINTS: Record<CriticalRule, string> = {
  zero_score:
    "The usual QA convention. The score the agent earned is still kept on the report.",
  fail_call:
    "The score still shows how the rest of the call went; the call is marked failed and raises an alert.",
};

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

const pts = (v: number | string) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function ScorecardEditor({
  orgId,
  scorecardId,
  canEdit,
  initial,
  nextVersion,
  today,
  rules,
  scopePanel,
  versionsPanel,
  versionCount,
}: {
  orgId: string;
  scorecardId: string;
  canEdit: boolean;
  initial: {
    name: string;
    description: string;
    passThreshold: number;
    definition: Definition;
  };
  nextVersion: number;
  /** Today's date in the organization's time zone, YYYY-MM-DD. */
  today: string;
  /** The compliance rules this scorecard checks, for the preview. */
  rules: PreviewRule[];
  scopePanel: React.ReactNode;
  versionsPanel: React.ReactNode;
  versionCount: number;
}) {
  const router = useRouter();
  const uid = useRef(0);
  const next = () => ++uid.current;
  const [tab, setTab] = useState<Tab>("criteria");
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [pass, setPass] = useState(String(initial.passThreshold));
  const [criticalRule, setCriticalRule] = useState<CriticalRule>(
    initial.definition.critical_rule ?? "zero_score",
  );
  const [sections, setSections] = useState<DraftSection[]>(() =>
    initial.definition.sections.map((s) => ({
      uid: next(),
      title: s.title,
      area: s.area ?? null,
      criteria: s.criteria.map((c) => ({ ...c, uid: next(), published: true })),
    })),
  );
  const [startsMode, setStartsMode] = useState<"every" | "date">("every");
  const [startsOn, setStartsOn] = useState(today);
  const [issues, setIssues] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const ro = !canEdit;

  // Leaving with unpublished changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const total = useMemo(
    () =>
      sections.reduce(
        (sum, s) => sum + s.criteria.reduce((a, c) => a + pts(c.points), 0),
        0,
      ),
    [sections],
  );
  const criticalCount = sections.reduce(
    (n, s) => n + s.criteria.filter((c) => c.critical).length,
    0,
  );
  const passNum = Math.min(100, Math.max(0, Number(pass) || 0));

  function update(fn: (draft: DraftSection[]) => DraftSection[]) {
    setSections((prev) => fn(prev));
    setDirty(true);
  }
  const takenKeys = (except?: number) =>
    sections.flatMap((s) =>
      s.criteria.filter((c) => c.uid !== except).map((c) => c.key),
    );

  function setSection(sectionUid: number, patch: Partial<DraftSection>) {
    update((prev) =>
      prev.map((s) => (s.uid === sectionUid ? { ...s, ...patch } : s)),
    );
  }

  function setCriterion(
    sectionUid: number,
    critUid: number,
    patch: Partial<DraftCriterion>,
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
                if (patch.label !== undefined && !c.published)
                  merged.key = keyFromLabel(patch.label, takenKeys(critUid));
                return merged;
              }),
            },
      ),
    );
  }

  const blankCriterion = (): DraftCriterion => ({
    uid: next(),
    published: false,
    key: keyFromLabel("New criterion", takenKeys()),
    label: "New criterion",
    guidance: "",
    points: 5,
    type: "yes_no",
    critical: false,
    allow_na: false,
  });

  function definitionFromDraft(): Definition {
    return {
      critical_rule: criticalRule,
      sections: sections.map((s) => ({
        title: s.title,
        area: s.area,
        criteria: s.criteria.map((c) => ({
          key: c.key,
          label: c.label,
          guidance: c.guidance,
          points: c.points as number,
          type: c.type,
          critical: c.critical,
          allow_na: c.allow_na,
        })),
      })),
    };
  }

  function publish() {
    setIssues([]);
    start(async () => {
      const res = await publishScorecard(orgId, scorecardId, {
        name,
        description,
        passThreshold: Number(pass),
        definition: definitionFromDraft(),
        effectiveDate: startsMode === "date" ? startsOn : null,
      });
      if (!res.ok) {
        setIssues("issues" in res && res.issues ? res.issues : [res.message]);
        setTab("criteria");
        toast.error(res.message);
        return;
      }
      toast.success(
        startsMode === "date"
          ? `Version ${res.version} published for calls made from ${startsOn}.`
          : `Version ${res.version} published. New audits use it.`,
      );
      setSections((prev) =>
        prev.map((s) => ({
          ...s,
          criteria: s.criteria.map((c) => ({ ...c, published: true })),
        })),
      );
      setDirty(false);
      setStartsMode("every");
      router.refresh();
    });
  }

  const TABS: { id: Tab; label: string }[] = [
    { id: "criteria", label: "Criteria" },
    { id: "preview", label: "Report preview" },
    { id: "scope", label: "Where it applies" },
    { id: "versions", label: `Versions (${versionCount})` },
  ];

  function onTabKey(e: React.KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const to =
      (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setTab(TABS[to]!.id);
    document.getElementById(`sc-tab-${TABS[to]!.id}`)?.focus();
  }

  return (
    <div className="grid gap-5">
      <div
        role="tablist"
        aria-label="Scorecard"
        className="flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-border)]"
      >
        {TABS.map((t, i) => (
          <button
            key={t.id}
            id={`sc-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`sc-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={cn(
              "border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:underline",
              tab === t.id
                ? "border-foreground text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
            {t.id === "criteria" && dirty && (
              <span className="bg-review ml-1.5 inline-block size-1.5 rounded-full align-middle" />
            )}
          </button>
        ))}
      </div>

      {/* Criteria */}
      <div
        role="tabpanel"
        id="sc-panel-criteria"
        aria-labelledby="sc-tab-criteria"
        hidden={tab !== "criteria"}
        className="grid gap-5"
      >
        <section className="bg-card grid gap-5 rounded-lg border p-5">
          <div className="grid gap-4 md:grid-cols-[1fr_140px]">
            <div className="grid gap-2">
              <Label htmlFor="sc-name">Name</Label>
              <Input
                id="sc-name"
                value={name}
                maxLength={80}
                disabled={ro}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="grid gap-2">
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
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="sc-desc">Description</Label>
              <Textarea
                id="sc-desc"
                value={description}
                maxLength={500}
                rows={2}
                disabled={ro}
                placeholder="Which calls this scorecard is for and what it measures."
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
          </div>

          <fieldset className="grid gap-2" disabled={ro}>
            <legend className="mb-2 text-sm font-medium">
              When a critical criterion is missed
            </legend>
            <div className="grid gap-2 md:grid-cols-2">
              {CRITICAL_RULES.map((r) => (
                <label
                  key={r}
                  className="has-[:checked]:border-foreground/40 has-[:checked]:bg-muted/50 flex cursor-pointer gap-3 rounded-md border p-3 has-[:disabled]:cursor-default"
                >
                  <input
                    type="radio"
                    name="critical-rule"
                    value={r}
                    checked={criticalRule === r}
                    onChange={() => {
                      setCriticalRule(r);
                      setDirty(true);
                    }}
                    className="accent-foreground mt-0.5"
                  />
                  <span className="grid gap-0.5">
                    <span className="text-sm font-medium">
                      {CRITICAL_RULE_LABELS[r]}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {CRITICAL_RULE_HINTS[r]}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <p className="text-muted-foreground border-t pt-4 text-sm">
            <span className="text-foreground font-medium tabular-nums">
              {total} points
            </span>{" "}
            in {sections.length}{" "}
            {sections.length === 1 ? "section" : "sections"} · passing needs{" "}
            {Math.ceil((total * passNum) / 100)} points ({passNum}%)
            {criticalCount > 0 &&
              ` · ${criticalCount} critical ${criticalCount === 1 ? "criterion" : "criteria"}`}
          </p>
        </section>

        {sections.map((s, si) => {
          const sectionPts = s.criteria.reduce((a, c) => a + pts(c.points), 0);
          return (
            <section
              key={s.uid}
              aria-label={s.title || `Section ${si + 1}`}
              className="bg-card grid rounded-lg border"
            >
              <div className="flex flex-wrap items-end gap-3 border-b px-4 py-3">
                <div className="grid min-w-48 flex-1 gap-1.5">
                  <Label
                    htmlFor={`s-${s.uid}-title`}
                    className="text-muted-foreground text-xs"
                  >
                    Category {si + 1}
                  </Label>
                  <Input
                    id={`s-${s.uid}-title`}
                    value={s.title}
                    maxLength={80}
                    disabled={ro}
                    className="font-medium"
                    onChange={(e) =>
                      setSection(s.uid, { title: e.target.value })
                    }
                  />
                </div>
                <div className="grid w-full gap-1.5 sm:w-60">
                  <Label
                    htmlFor={`s-${s.uid}-area`}
                    className="text-muted-foreground text-xs"
                  >
                    Counts toward
                  </Label>
                  <select
                    id={`s-${s.uid}-area`}
                    value={s.area ?? ""}
                    disabled={ro}
                    onChange={(e) =>
                      setSection(s.uid, {
                        area: (e.target.value ||
                          null) as PerformanceArea | null,
                      })
                    }
                    className="border-input bg-card h-9 rounded-md border px-2 text-sm disabled:opacity-60"
                  >
                    <option value="">No performance area</option>
                    {PERFORMANCE_AREAS.map((a) => (
                      <option key={a} value={a}>
                        {AREA_LABELS[a]}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-muted-foreground pb-2 text-xs whitespace-nowrap tabular-nums">
                  {sectionPts} pts
                  {total > 0 && ` · ${Math.round((sectionPts / total) * 100)}%`}
                </p>
                {!ro && (
                  <div className="flex gap-0.5 pb-0.5">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Move category up"
                      disabled={si === 0}
                      onClick={() => update((prev) => move(prev, si, si - 1))}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Move category down"
                      disabled={si === sections.length - 1}
                      onClick={() => update((prev) => move(prev, si, si + 1))}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Delete category"
                      disabled={sections.length === 1}
                      onClick={() => {
                        if (
                          s.criteria.length > 1 &&
                          !confirm(
                            `Delete "${s.title || "this category"}" and its ${s.criteria.length} criteria?`,
                          )
                        )
                          return;
                        update((prev) => prev.filter((x) => x.uid !== s.uid));
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                )}
              </div>

              <ol className="divide-y">
                {s.criteria.map((c, ci) => (
                  <li key={c.uid}>
                    <fieldset className="grid gap-3 px-4 py-3" disabled={ro}>
                      <legend className="sr-only">
                        Criterion {ci + 1} of {s.title}
                      </legend>
                      <div className="grid gap-3 sm:grid-cols-[1fr_84px_150px_auto] sm:items-end">
                        <div className="grid gap-1.5">
                          <Label
                            htmlFor={`c-${c.uid}-label`}
                            className="text-muted-foreground text-xs"
                          >
                            Criterion
                          </Label>
                          <Input
                            id={`c-${c.uid}-label`}
                            value={c.label}
                            maxLength={120}
                            onChange={(e) =>
                              setCriterion(s.uid, c.uid, {
                                label: e.target.value,
                              })
                            }
                          />
                        </div>
                        <div className="grid gap-1.5">
                          <Label
                            htmlFor={`c-${c.uid}-points`}
                            className="text-muted-foreground text-xs"
                          >
                            Points
                          </Label>
                          <Input
                            id={`c-${c.uid}-points`}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100}
                            value={c.points}
                            onChange={(e) =>
                              setCriterion(s.uid, c.uid, {
                                points: e.target.value,
                              })
                            }
                          />
                        </div>
                        <div className="grid gap-1.5">
                          <Label
                            htmlFor={`c-${c.uid}-type`}
                            className="text-muted-foreground text-xs"
                          >
                            Scoring
                          </Label>
                          <select
                            id={`c-${c.uid}-type`}
                            value={c.type}
                            onChange={(e) =>
                              setCriterion(s.uid, c.uid, {
                                type: e.target.value as CriterionType,
                              })
                            }
                            className="border-input bg-card h-9 rounded-md border px-2 text-sm disabled:opacity-60"
                          >
                            <option value="yes_no">Met / not met</option>
                            <option value="scale">Partial credit</option>
                          </select>
                        </div>
                        {!ro && (
                          <div className="flex gap-0.5 pb-0.5">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              aria-label="Move criterion up"
                              disabled={ci === 0}
                              onClick={() =>
                                setSection(s.uid, {
                                  criteria: move(s.criteria, ci, ci - 1),
                                })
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
                                setSection(s.uid, {
                                  criteria: move(s.criteria, ci, ci + 1),
                                })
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
                                setSection(s.uid, {
                                  criteria: s.criteria.filter(
                                    (y) => y.uid !== c.uid,
                                  ),
                                })
                              }
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="grid gap-1.5">
                        <Label
                          htmlFor={`c-${c.uid}-guidance`}
                          className="text-muted-foreground text-xs"
                        >
                          What good looks like
                        </Label>
                        <Textarea
                          id={`c-${c.uid}-guidance`}
                          value={c.guidance}
                          maxLength={1000}
                          rows={2}
                          className="min-h-0"
                          placeholder="What earns the points, and when the criterion does not apply."
                          onChange={(e) =>
                            setCriterion(s.uid, c.uid, {
                              guidance: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="accent-foreground"
                            checked={c.critical}
                            onChange={(e) =>
                              setCriterion(s.uid, c.uid, {
                                critical: e.target.checked,
                              })
                            }
                          />
                          Critical
                          <span className="text-muted-foreground text-xs">
                            (a miss fails the call)
                          </span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="accent-foreground"
                            checked={c.allow_na}
                            onChange={(e) =>
                              setCriterion(s.uid, c.uid, {
                                allow_na: e.target.checked,
                              })
                            }
                          />
                          Can be &ldquo;not applicable&rdquo;
                        </label>
                      </div>
                    </fieldset>
                  </li>
                ))}
              </ol>
              {!ro && (
                <div className="border-t px-4 py-2.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSection(s.uid, {
                        criteria: [...s.criteria, blankCriterion()],
                      })
                    }
                  >
                    <Plus /> Add criterion
                  </Button>
                </div>
              )}
            </section>
          );
        })}

        {!ro && (
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={() =>
              update((prev) => [
                ...prev,
                {
                  uid: next(),
                  title: `Category ${prev.length + 1}`,
                  area: null,
                  criteria: [blankCriterion()],
                },
              ])
            }
          >
            <Plus /> Add category
          </Button>
        )}
      </div>

      {/* Preview */}
      <div
        role="tabpanel"
        id="sc-panel-preview"
        aria-labelledby="sc-tab-preview"
        hidden={tab !== "preview"}
      >
        <ScorecardPreview
          name={name}
          passThreshold={passNum}
          criticalRule={criticalRule}
          sections={sections.map((s) => ({
            title: s.title,
            area: s.area,
            criteria: s.criteria.map((c) => ({ ...c, points: pts(c.points) })),
          }))}
          rules={rules}
        />
      </div>

      <div
        role="tabpanel"
        id="sc-panel-scope"
        aria-labelledby="sc-tab-scope"
        hidden={tab !== "scope"}
      >
        {scopePanel}
      </div>
      <div
        role="tabpanel"
        id="sc-panel-versions"
        aria-labelledby="sc-tab-versions"
        hidden={tab !== "versions"}
      >
        {versionsPanel}
      </div>

      {!ro && (tab === "criteria" || tab === "preview") && (
        <div className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky bottom-0 z-10 -mx-1 grid gap-3 border-t px-1 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Label htmlFor="sc-starts" className="text-muted-foreground">
                Use version {nextVersion} for
              </Label>
              <select
                id="sc-starts"
                value={startsMode}
                onChange={(e) =>
                  setStartsMode(e.target.value as "every" | "date")
                }
                className="border-input bg-card h-9 rounded-md border px-2 text-sm"
              >
                <option value="every">every call audited from now on</option>
                <option value="date">calls made on or after a date</option>
              </select>
              {startsMode === "date" && (
                <Input
                  type="date"
                  aria-label="First day of calls scored with this version"
                  value={startsOn}
                  onChange={(e) => setStartsOn(e.target.value)}
                  className="h-9 w-40"
                />
              )}
            </div>
            <div className="ml-auto flex items-center gap-3">
              {dirty && (
                <span className="text-review text-xs">Unpublished changes</span>
              )}
              <Button
                type="button"
                onClick={publish}
                disabled={
                  pending || !dirty || (startsMode === "date" && !startsOn)
                }
              >
                {pending ? "Publishing…" : `Publish version ${nextVersion}`}
              </Button>
            </div>
          </div>
          {issues.length > 0 && (
            <ul
              className="text-destructive list-disc pl-5 text-sm"
              role="alert"
            >
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
