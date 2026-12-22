/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import {
  getActiveSchoolId,
  getActiveSchoolManifest,
  getDefaultSchoolId,
  type SchoolId,
  type SchoolManifest,
} from './schoolRegistry';

export type SchoolEdition = SchoolId;
export type SchoolEditionMeta = SchoolManifest;

/**
 * Legacy compile-time defaults preserved for backward compatibility with older tests/imports.
 * Runtime UI components should subscribe via `useActiveSchool()` or `getActiveSchoolManifest()`.
 */
export const SCHOOL_EDITION: SchoolEdition = getDefaultSchoolId();
export const IS_BUCT_EDITION = SCHOOL_EDITION === 'buct';
export const IS_NWPU_EDITION = SCHOOL_EDITION === 'nwpu';
export const SCHOOL_META: SchoolEditionMeta = getActiveSchoolManifest();

export function isActiveSchoolBuct(): boolean {
  return getActiveSchoolId() === 'buct';
}

export function isActiveSchoolNwpu(): boolean {
  return getActiveSchoolId() === 'nwpu';
}
