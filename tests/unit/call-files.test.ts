import { describe, expect, it } from "vitest";
import {
  audioMimeFor,
  formatDuration,
  isJunkPath,
  matchAgent,
  parseFilenameMeta,
  storageFileName,
  utcOffsetMinutesFor,
} from "@/lib/calls/files";
import { inspectAudioHeader } from "@/lib/calls/audio-header";

describe("accepted files", () => {
  it("maps extensions to stored MIME types", () => {
    expect(audioMimeFor("call.WAV")).toBe("audio/wav");
    expect(audioMimeFor("folder/x.m4a")).toBe("audio/mp4");
    expect(audioMimeFor("notes.txt")).toBeNull();
    expect(audioMimeFor("noext")).toBeNull();
  });

  it("skips system files from folders and ZIPs", () => {
    expect(isJunkPath("__MACOSX/a.wav")).toBe(true);
    expect(isJunkPath("calls/.DS_Store")).toBe(true);
    expect(isJunkPath("calls/2026/a.wav")).toBe(false);
  });

  it("makes safe storage names", () => {
    expect(storageFileName("Simu ya Bi. Neema (1).wav")).toBe(
      "Simu_ya_Bi._Neema_1.wav",
    );
    expect(storageFileName("../../etc/passwd.mp3")).toBe("passwd.mp3");
    expect(storageFileName("✨.wav")).toBe("recording.wav");
  });
});

describe("file name metadata", () => {
  it("reads local recorder timestamps as East Africa time", () => {
    expect(parseFilenameMeta("20261201_143005_AG102_IN.wav").occurredAt).toBe(
      "2026-12-01T11:30:05.000Z",
    );
    expect(parseFilenameMeta("2026-12-01 14-30.mp3").occurredAt).toBe(
      "2026-12-01T11:30:00.000Z",
    );
    expect(
      parseFilenameMeta("20261201_143005.wav", utcOffsetMinutesFor("RW"))
        .occurredAt,
    ).toBe("2026-12-01T12:30:05.000Z");
  });

  it("ignores impossible dates and reads direction", () => {
    expect(parseFilenameMeta("20261399_999999.wav").occurredAt).toBeNull();
    expect(parseFilenameMeta("x_IN_y.wav").direction).toBe("inbound");
    expect(parseFilenameMeta("outbound-123.wav").direction).toBe("outbound");
    expect(parseFilenameMeta("insurance.wav").direction).toBeNull();
  });
});

describe("agent matching", () => {
  const agents = [
    { id: "a1", external_id: "AG102", filename_pattern: null },
    { id: "a2", external_id: "AG10", filename_pattern: null },
    { id: "a3", external_id: null, filename_pattern: "neema" },
    { id: "a4", external_id: null, filename_pattern: "*_q7_*" },
    { id: "a5", external_id: "AG200", filename_pattern: null, archived: true },
  ];

  it("matches whole external-id tokens, substrings and globs", () => {
    expect(matchAgent("20261201_AG102_IN.wav", agents)).toBe("a1");
    expect(matchAgent("20261201_ag10.wav", agents)).toBe("a2");
    expect(matchAgent("Neema-call.mp3", agents)).toBe("a3");
    expect(matchAgent("x_q7_y.wav", agents)).toBe("a4");
  });

  it("returns null when nothing or several agents match, and skips archived agents", () => {
    expect(matchAgent("unknown.wav", agents)).toBeNull();
    expect(matchAgent("AG102_neema.wav", agents)).toBeNull();
    expect(matchAgent("AG200.wav", agents)).toBeNull();
  });
});

describe("audio headers", () => {
  function wav(channels: number, seconds: number, rate = 8000) {
    const bytesPerSample = 2;
    const dataSize = seconds * rate * channels * bytesPerSample;
    const b = new Uint8Array(44);
    const v = new DataView(b.buffer);
    const put = (at: number, s: string) =>
      [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
    put(0, "RIFF");
    v.setUint32(4, 36 + dataSize, true);
    put(8, "WAVE");
    put(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, channels, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * channels * bytesPerSample, true);
    v.setUint16(32, channels * bytesPerSample, true);
    v.setUint16(34, 16, true);
    put(36, "data");
    v.setUint32(40, dataSize, true);
    return b;
  }

  it("reads WAV channels and duration", () => {
    expect(inspectAudioHeader(wav(2, 90))).toEqual({
      channels: 2,
      durationMs: 90000,
    });
    expect(inspectAudioHeader(wav(1, 5))).toEqual({
      channels: 1,
      durationMs: 5000,
    });
  });

  it("reads MP3 channel mode after an ID3 tag", () => {
    const mono = new Uint8Array([
      0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 2, 0, 0, 0xff, 0xfb, 0x90, 0xc4,
    ]);
    const stereo = new Uint8Array([0xff, 0xfb, 0x90, 0x44]);
    expect(inspectAudioHeader(mono).channels).toBe(1);
    expect(inspectAudioHeader(stereo).channels).toBe(2);
    expect(inspectAudioHeader(new Uint8Array([1, 2, 3, 4]))).toEqual({
      channels: null,
      durationMs: null,
    });
  });

  it("formats durations", () => {
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("—");
  });
});
