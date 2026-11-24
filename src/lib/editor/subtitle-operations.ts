// ---------------------------------------------------------------------------
// Subtitle (字幕) operations — cues live on Timeline.subtitles, one entry per
// line, generated from whisper transcription segments.
// ---------------------------------------------------------------------------

import type { SubtitleCue, Timeline } from '../../types/timeline';

export interface TranscriptionSegment {
  start: number;
  end: number;
  text: string;
}

function newCueId(): string {
  return 'sub-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** 把一条长字幕按最大时长/字数切成多条（剪映"智能分句"的极简版） */
function splitLongCue(cue: SubtitleCue, maxChars: number, maxDur: number): SubtitleCue[] {
  const text = cue.text.trim();
  if ((text.length <= maxChars && cue.endTime - cue.startTime <= maxDur) || text.length === 0) {
    return [cue];
  }
  // 优先按中文标点断句，其次按字数硬切
  const parts: string[] = [];
  let buf = '';
  for (const ch of text) {
    buf += ch;
    if ('，。！？；、,.!?;'.includes(ch) && buf.trim().length >= Math.floor(maxChars / 3)) {
      parts.push(buf.trim());
      buf = '';
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  while (parts.some((p) => p.length > maxChars)) {
    const i = parts.findIndex((p) => p.length > maxChars);
    const p = parts[i];
    parts.splice(i, 1, p.slice(0, maxChars), p.slice(maxChars));
  }
  const dur = cue.endTime - cue.startTime;
  const total = parts.reduce((s, p) => s + p.length, 0) || 1;
  let t = cue.startTime;
  return parts.map((p, idx) => {
    const segDur = idx === parts.length - 1 ? cue.endTime - t : (dur * p.length) / total;
    const c: SubtitleCue = {
      id: newCueId(),
      text: p,
      startTime: Math.round(t * 100) / 100,
      endTime: Math.round((t + Math.max(0.2, segDur)) * 100) / 100,
      clipId: cue.clipId,
      trackId: cue.trackId,
    };
    t += segDur;
    return c;
  });
}

/**
 * 从转录分段生成字幕并合并进时间线。
 * 去重规则：与已有字幕区间重叠(>50%)且来自同一片段的旧字幕被替换。
 * 返回 { timeline, added }。
 */
export function importTranscriptionSubtitles(
  timeline: Timeline,
  segments: TranscriptionSegment[],
  offset = 0,
  source?: { clipId?: string; trackId?: string },
  opts?: { maxChars?: number; maxDuration?: number },
): { timeline: Timeline; added: number } {
  const maxChars = opts?.maxChars ?? 18;
  const maxDur = opts?.maxDuration ?? 6;
  const clean = segments
    .filter((s) => s.text && s.text.trim())
    .map((s) => ({
      start: Math.max(0, s.start + offset),
      end: Math.max(0.2, s.end + offset),
      text: s.text.trim(),
    }))
    .sort((a, b) => a.start - b.start);
  if (clean.length === 0) return { timeline, added: 0 };

  // 先按重叠区间移除同片段来源的旧字幕（重新生成=覆盖）
  const incoming = clean.flatMap((s) =>
    splitLongCue(
      { id: newCueId(), text: s.text, startTime: s.start, endTime: s.end, clipId: source?.clipId, trackId: source?.trackId },
      maxChars,
      maxDur,
    ),
  );
  const incRanges = incoming.map((c) => [c.startTime, c.endTime] as const);
  const covered = (existing: SubtitleCue): boolean => {
    // 同一片段来源 + 时间重叠过半 → 视为被新字幕覆盖
    if (source?.clipId && existing.clipId && existing.clipId !== source.clipId) return false;
    const eDur = Math.max(0.001, existing.endTime - existing.startTime);
    for (const [s, e] of incRanges) {
      const ov = Math.min(existing.endTime, e) - Math.max(existing.startTime, s);
      if (ov > eDur * 0.5) return true;
    }
    return false;
  };

  const old = timeline.subtitles ?? [];
  const kept = old.filter((c) => !covered(c));
  const merged = [...kept, ...incoming].sort((a, b) => a.startTime - b.startTime);
  return { timeline: { ...timeline, subtitles: merged }, added: incoming.length };
}

/** 播放头当前时刻的可见字幕（可能多条叠加） */
export function activeSubtitles(timeline: Timeline, time: number): SubtitleCue[] {
  const subs = timeline.subtitles;
  if (!subs || subs.length === 0) return [];
  return subs.filter((c) => c.startTime <= time && c.endTime > time);
}

/** 编辑字幕文本 */
export function updateSubtitleText(timeline: Timeline, cueId: string, text: string): Timeline {
  const subs = timeline.subtitles ?? [];
  return { ...timeline, subtitles: subs.map((c) => (c.id === cueId ? { ...c, text } : c)) };
}

/** 移动字幕（时间+可选换轨留痕） */
export function moveSubtitle(timeline: Timeline, cueId: string, newStart: number, newEnd?: number): Timeline {
  const subs = timeline.subtitles ?? [];
  return {
    ...timeline,
    subtitles: subs.map((c) => {
      if (c.id !== cueId) return c;
      const dur = newEnd != null && newEnd > newStart ? newEnd - newStart : c.endTime - c.startTime;
      const st = Math.max(0, newStart);
      return { ...c, startTime: st, endTime: st + dur };
    }),
  };
}

/** 删除字幕 */
export function deleteSubtitle(timeline: Timeline, cueId: string): Timeline {
  const subs = timeline.subtitles ?? [];
  return { ...timeline, subtitles: subs.filter((c) => c.id !== cueId) };
}

/** 导出 SRT（"复制字幕"与将来外挂字幕用） */
export function subtitlesToSrt(timeline: Timeline): string {
  const subs = [...(timeline.subtitles ?? [])].sort((a, b) => a.startTime - b.startTime);
  const fmt = (t: number): string => {
    const ms = Math.round((t % 1) * 1000);
    const s = Math.floor(t) % 60;
    const m = Math.floor(t / 60) % 60;
    const h = Math.floor(t / 3600);
    const pad = (n: number, w = 2) => String(n).padStart(w, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
  };
  return subs.map((c, i) => `${i + 1}\n${fmt(c.startTime)} --> ${fmt(c.endTime)}\n${c.text}\n`).join('\n');
}
