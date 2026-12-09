import type { Segment, SpeakerRole } from "@/lib/providers/transcription/types";

/**
 * Deciding which speaker is the agent. The provider only says "A"/"B" (or channel 1/2).
 * Agents open contact-center calls with a greeting and introduce themselves, so speakers
 * are scored on that in the first turns; the first speaker wins ties. A reviewer can swap
 * the roles on the call page when the guess is wrong.
 */

const AGENT_PHRASES = [
  // English
  "thank you for calling",
  "thanks for calling",
  "welcome to",
  "my name is",
  "how may i help",
  "how can i help",
  "how can i assist",
  "speaking",
  // Swahili
  "karibu",
  "asante kwa kupiga",
  "jina langu",
  "naitwa",
  "naweza kukusaidia",
  "nikusaidie",
  "nikusaidieje",
  "nikuhudumie",
  "huduma kwa wateja",
];

const OPENING_TURNS = 4;

export type SpeakerRoles = Record<string, SpeakerRole>;

export function guessSpeakerRoles(
  segments: Segment[],
  opts: { agentSpeaker?: string } = {},
): SpeakerRoles {
  const speakers = [...new Set(segments.map((s) => s.speaker))];
  if (speakers.length === 0) return {};

  let agent =
    opts.agentSpeaker && speakers.includes(opts.agentSpeaker)
      ? opts.agentSpeaker
      : undefined;
  if (!agent) {
    const score = new Map<string, number>(speakers.map((s) => [s, 0]));
    segments.slice(0, OPENING_TURNS).forEach((seg, i) => {
      const text = seg.text.toLowerCase();
      const hits = AGENT_PHRASES.filter((p) => text.includes(p)).length;
      score.set(
        seg.speaker,
        (score.get(seg.speaker) ?? 0) + hits * 2 + (i === 0 ? 1 : 0),
      );
    });
    agent = [...score.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  }

  if (speakers.length === 1) return { [agent]: "agent" };

  // The customer is the other speaker who talks the most; anyone else (IVR, transfer) is unknown.
  const talk = new Map<string, number>();
  for (const s of segments)
    talk.set(
      s.speaker,
      (talk.get(s.speaker) ?? 0) + Math.max(0, s.end_ms - s.start_ms),
    );
  const customer = speakers
    .filter((s) => s !== agent)
    .sort((a, b) => (talk.get(b) ?? 0) - (talk.get(a) ?? 0))[0]!;

  return Object.fromEntries(
    speakers.map((s) => [
      s,
      s === agent ? "agent" : s === customer ? "customer" : "unknown",
    ]),
  );
}

export function applySpeakerRoles(
  segments: Segment[],
  roles: SpeakerRoles,
): Segment[] {
  return segments.map((s) => ({ ...s, role: roles[s.speaker] ?? "unknown" }));
}

/** Swap agent and customer; other roles stay. */
export function swapSpeakerRoles(roles: SpeakerRoles): SpeakerRoles {
  return Object.fromEntries(
    Object.entries(roles).map(([k, r]) => [
      k,
      r === "agent" ? "customer" : r === "customer" ? "agent" : r,
    ]),
  );
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** Talk time per role in ms. */
export function talkTime(segments: Segment[]): Record<SpeakerRole, number> {
  const out: Record<SpeakerRole, number> = {
    agent: 0,
    customer: 0,
    unknown: 0,
  };
  for (const s of segments) out[s.role] += Math.max(0, s.end_ms - s.start_ms);
  return out;
}

/**
 * Some recorders save "stereo" files with the same mixed audio on both channels. Transcribed
 * per channel, those give two near-identical transcripts. True when channel 1 and channel 2
 * share most of their words, so the pipeline can re-run the file with speaker detection.
 */
export function channelsLookDuplicated(segments: Segment[]): boolean {
  const words = (speaker: string) =>
    segments
      .filter((s) => s.speaker === speaker)
      .flatMap((s) => s.text.toLowerCase().split(/[^\p{L}\p{N}']+/u))
      .filter((w) => w.length > 1);
  const a = words("ch1");
  const b = words("ch2");
  if (a.length < 20 || b.length < 20) return false;
  const setB = new Set(b);
  const shared = a.filter((w) => setB.has(w)).length;
  const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
  return shared / a.length > 0.8 && ratio > 0.8;
}
