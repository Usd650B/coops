import { describe, expect, it, vi } from "vitest";
import {
  buildRequestBody,
  cleanKeyterms,
  createAssemblyAiProvider,
  downgradeWarnings,
  normalizeTranscript,
  requestVariants,
  type AaiTranscript,
} from "@/lib/providers/transcription/assemblyai";
import {
  applySpeakerRoles,
  channelsLookDuplicated,
  guessSpeakerRoles,
  swapSpeakerRoles,
} from "@/lib/calls/segments";
import type { Segment } from "@/lib/providers/transcription/types";

const req = {
  audioUrl: "https://x.test/a.wav",
  multichannel: false,
  keyterms: ["M-Pesa", "Tigo Pesa"],
  redactPii: true,
};

describe("AssemblyAI request", () => {
  it("asks Universal-2 for Swahili/English with code switching, diarization, vocabulary and redaction", () => {
    const body = buildRequestBody(req, requestVariants(req)[0]!);
    expect(body).toMatchObject({
      audio_url: req.audioUrl,
      speech_models: ["universal-2"],
      language_detection: true,
      language_detection_options: {
        expected_languages: ["sw", "en"],
        code_switching: true,
      },
      speaker_labels: true,
      keyterms_prompt: ["M-Pesa", "Tigo Pesa"],
      redact_pii: true,
    });
    expect(body.multichannel).toBeUndefined();
  });

  it("uses channels instead of speaker detection for stereo files", () => {
    const body = buildRequestBody(
      { ...req, multichannel: true },
      requestVariants(req)[0]!,
    );
    expect(body.multichannel).toBe(true);
    expect(body.speaker_labels).toBeUndefined();
  });

  it("downgrades step by step and explains each downgrade", () => {
    const v = requestVariants(req);
    expect(v.map((x) => [x.codeSwitching, x.keyterms, x.redact])).toEqual([
      [true, true, true],
      [false, true, true],
      [false, false, true],
      [false, false, false],
    ]);
    expect(downgradeWarnings(v[0]!, v[3]!)).toHaveLength(3);
    expect(
      requestVariants({ ...req, keyterms: [], redactPii: false }),
    ).toHaveLength(2);
  });

  it("cleans vocabulary: trims, dedupes, drops long phrases", () => {
    expect(
      cleanKeyterms([
        " M-Pesa ",
        "m-pesa",
        "x",
        "one two three four five six seven",
        "Halo  Pesa",
      ]),
    ).toEqual(["M-Pesa", "Halo Pesa"]);
  });

  it("retries a language-option rejection and stops on other errors", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "code_switching is not available for sw" }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "job_1" }), { status: 200 }),
      );
    const p = createAssemblyAiProvider({
      apiKey: "k",
      region: "us",
      fetchImpl: fetchImpl as typeof fetch,
    });
    const out = await p.submit(req);
    expect(out.jobId).toBe("job_1");
    expect(out.warnings[0]).toMatch(/Code-switching/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const bad = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "audio_url not found" }), {
        status: 400,
      }),
    );
    const p2 = createAssemblyAiProvider({
      apiKey: "k",
      region: "us",
      fetchImpl: bad as typeof fetch,
    });
    await expect(p2.submit(req)).rejects.toThrow(/audio_url not found/);
    expect(bad).toHaveBeenCalledTimes(1);
  });

  it("maps provider job states", async () => {
    const make = (body: object) =>
      createAssemblyAiProvider({
        apiKey: "k",
        region: "eu",
        fetchImpl: (async () =>
          new Response(JSON.stringify(body), { status: 200 })) as typeof fetch,
      });
    expect(await make({ id: "j", status: "processing" }).check("j")).toEqual({
      state: "pending",
    });
    expect(
      await make({
        id: "j",
        status: "error",
        error: "Transcoding failed",
      }).check("j"),
    ).toEqual({
      state: "failed",
      error: "Transcoding failed",
    });
  });
});

describe("transcript normalisation", () => {
  const base: AaiTranscript = {
    id: "j",
    status: "completed",
    audio_duration: 61.5,
    language_code: "sw",
    speech_model_used: "universal-2",
  };

  it("turns utterances into segments", () => {
    const r = normalizeTranscript({
      ...base,
      text: "Habari. Nisaidie.",
      utterances: [
        { speaker: "A", start: 0, end: 1200, text: "Habari.", confidence: 0.9 },
        {
          speaker: "B",
          start: 1300,
          end: 2400,
          text: "Nisaidie.",
          confidence: 0.8,
        },
      ],
    });
    expect(r.durationMs).toBe(61500);
    expect(r.languageCode).toBe("sw");
    expect(r.model).toBe("universal-2");
    expect(r.segments.map((s) => s.speaker)).toEqual(["A", "B"]);
    expect(r.warnings).toEqual([]);
  });

  it("labels channels in stereo results", () => {
    const r = normalizeTranscript({
      ...base,
      utterances: [
        { speaker: "1A", channel: "1", start: 0, end: 900, text: "Karibu" },
        { speaker: "2A", channel: "2", start: 1000, end: 1900, text: "Asante" },
      ],
    });
    expect(r.segments.map((s) => s.speaker)).toEqual(["ch1", "ch2"]);
  });

  it("falls back to words, then to plain text, and warns about a single speaker", () => {
    const r = normalizeTranscript({
      ...base,
      words: [
        { text: "hello", start: 0, end: 300, speaker: null },
        { text: "there", start: 300, end: 600, speaker: null },
      ],
    });
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0]!.text).toBe("hello there");
    expect(r.warnings.join(" ")).toMatch(/Only one speaker/);
    expect(
      normalizeTranscript({ ...base, text: "just text" }).segments[0]!.end_ms,
    ).toBe(61500);
  });
});

describe("speaker roles", () => {
  const seg = (
    speaker: string,
    text: string,
    start: number,
    end: number,
  ): Segment => ({
    speaker,
    role: "unknown",
    start_ms: start,
    end_ms: end,
    text,
    confidence: null,
  });

  it("finds the agent by greeting even when the caller speaks first", () => {
    const segments = [
      seg("A", "Hello?", 0, 500),
      seg(
        "B",
        "Karibu Benki ya Wananchi, jina langu ni Neema, nikusaidieje?",
        600,
        4000,
      ),
      seg("A", "Nina tatizo na kadi yangu", 4100, 6000),
    ];
    const roles = guessSpeakerRoles(segments);
    expect(roles).toEqual({ A: "customer", B: "agent" });
    expect(applySpeakerRoles(segments, roles).map((s) => s.role)).toEqual([
      "customer",
      "agent",
      "customer",
    ]);
    expect(swapSpeakerRoles(roles)).toEqual({ A: "agent", B: "customer" });
  });

  it("defaults to the first speaker and marks extra speakers unknown", () => {
    const roles = guessSpeakerRoles([
      seg("A", "Hi", 0, 1000),
      seg("B", "Hey", 1000, 9000),
      seg("C", "Press one", 9000, 9500),
    ]);
    expect(roles).toEqual({ A: "agent", B: "customer", C: "unknown" });
  });

  it("detects stereo files with the same audio on both channels", () => {
    const words =
      "habari ya asubuhi karibu benki nina tatizo na kadi yangu tafadhali nisaidie haraka sana leo asante";
    const twin = [
      seg("ch1", `${words} ${words}`, 0, 1),
      seg("ch2", `${words} ${words}`, 0, 1),
    ];
    expect(channelsLookDuplicated(twin)).toBe(true);
    const split = [
      seg("ch1", `${words} ${words}`, 0, 1),
      seg(
        "ch2",
        "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty",
        0,
        1,
      ),
    ];
    expect(channelsLookDuplicated(split)).toBe(false);
  });
});
