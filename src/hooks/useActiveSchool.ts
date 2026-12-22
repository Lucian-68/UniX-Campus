/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import { useCallback, useEffect, useState } from 'react';
import {
  getActiveSchoolManifest,
  getAllSchoolManifests,
  setActiveSchoolId,
  subscribeActiveSchool,
  type SchoolId,
  type SchoolManifest,
} from '../config/schoolRegistry';

export function useActiveSchool() {
  const [school, setSchool] = useState<SchoolManifest>(() => getActiveSchoolManifest());
  const [allSchools, setAllSchools] = useState<readonly SchoolManifest[]>(() =>
    getAllSchoolManifests(),
  );

  useEffect(() => {
    return subscribeActiveSchool((_id, manifest) => {
      setSchool(manifest);
      setAllSchools([...getAllSchoolManifests()]);
    });
  }, []);

  const switchSchool = useCallback((nextId: SchoolId) => {
    return setActiveSchoolId(nextId);
  }, []);

  return {
    school,
    schoolId: school.id,
    allSchools,
    switchSchool,
    isNwpu: school.id === 'nwpu',
    isBuct: school.id === 'buct',
    isWisedu: school.portalType === 'wisedu',
    isGeneric: school.portalType === 'generic',
  } as const;
}
