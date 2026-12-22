/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import type { SchoolManifest } from '../config/schoolRegistry';
import type { Course } from '../types/aura';

interface UniXWidgetPluginInterface {
  updateTimetableSnapshot(opts: { payloadJson: string }): Promise<{ updated: boolean }>;
}

const UniXWidgetNative = registerPlugin<UniXWidgetPluginInterface>('UniXWidget');

export interface WidgetCourseEntry {
  readonly id: string;
  readonly title: string;
  readonly room: string;
  readonly teacher: string;
  readonly weekday: number;
  readonly start: string;
  readonly end: string;
  readonly weeks: string;
  readonly activeWeeks: readonly number[];
}

export interface WidgetTimetablePayload {
  readonly schemaVersion: 1;
  readonly schoolId: string;
  readonly schoolName: string;
  readonly shortCode: string;
  readonly semesterStart: string;
  readonly updatedAt: string;
  readonly courses: readonly WidgetCourseEntry[];
}

/**
 * Expands a UniX Chinese week expression (e.g. "1-16周", "1-15周(单)", "2-8,10-14周")
 * into sorted active week numbers (1..24) so the native Android widget can evaluate
 * today's classes 100% offline in Java without a JS engine.
 */
export function expandWeeksList(weeksExpr: string): number[] {
  const raw = String(weeksExpr || '').trim();
  if (!raw) return Array.from({ length: 20 }, (_, i) => i + 1);

  const oddOnly = raw.includes('单');
  const evenOnly = raw.includes('双');
  const set = new Set<number>();

  const normalized = raw
    .replace(/第/g, '')
    .replace(/周/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[，、;；]/g, ',');

  for (const part of normalized.split(',')) {
    const seg = part.trim();
    if (!seg) continue;
    const range = seg.match(/^(\d{1,2})\s*[-~至]\s*(\d{1,2})$/);
    if (range) {
      const a = Math.max(1, Number.parseInt(range[1], 10));
      const b = Math.min(25, Number.parseInt(range[2], 10));
      for (let w = a; w <= b; w += 1) {
        if (oddOnly && w % 2 === 0) continue;
        if (evenOnly && w % 2 === 1) continue;
        set.add(w);
      }
    } else if (/^\d{1,2}$/.test(seg)) {
      const w = Number.parseInt(seg, 10);
      if (w >= 1 && w <= 25) set.add(w);
    }
  }

  if (set.size === 0) {
    return Array.from({ length: 20 }, (_, i) => i + 1);
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Pure builder producing the compact JSON payload consumed by `UniXTimetableWidgetProvider`.
 */
export function buildWidgetTimetablePayload(
  courses: readonly Course[],
  semesterStart: string,
  school: Pick<SchoolManifest, 'id' | 'schoolName' | 'shortCode'>,
  now: Date = new Date(),
): WidgetTimetablePayload {
  const entries: WidgetCourseEntry[] = courses.map((c) => ({
    id: c.id,
    title: c.title,
    room: c.room || '待定教室',
    teacher: c.teacher || '',
    weekday: c.weekday,
    start: c.start,
    end: c.end,
    weeks: c.weeks || '1-20周',
    activeWeeks: expandWeeksList(c.weeks),
  }));

  return {
    schemaVersion: 1,
    schoolId: school.id,
    schoolName: school.schoolName,
    shortCode: school.shortCode,
    semesterStart,
    updatedAt: now.toISOString(),
    courses: entries,
  };
}

let lastPushedSignature = '';

/**
 * Pushes updated timetable data to the Android home-screen AppWidget if running natively.
 * Safe no-op on web/browser preview.
 */
export async function syncNativeTimetableWidget(
  courses: readonly Course[],
  semesterStart: string,
  school: Pick<SchoolManifest, 'id' | 'schoolName' | 'shortCode'>,
): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return false;
  }
  const payload = buildWidgetTimetablePayload(courses, semesterStart, school);
  const signature = `${payload.schoolId}|${payload.semesterStart}|${payload.courses
    .map((c) => `${c.id}:${c.weekday}:${c.start}:${c.end}:${c.room}:${c.weeks}`)
    .join(';')}`;
  if (signature === lastPushedSignature) return true;
  lastPushedSignature = signature;

  try {
    const res = await UniXWidgetNative.updateTimetableSnapshot({
      payloadJson: JSON.stringify(payload),
    });
    return Boolean(res?.updated);
  } catch {
    return false;
  }
}
