import { useMemo, useState } from 'react';
import type { FolioItem } from '../types/aura';

export function useFolioFilter(folios: FolioItem[]) {
  const [query, setQuery] = useState<string>('');
  const [selectedCourse, setSelectedCourse] = useState<string>('ALL');

  const counts = useMemo(() => {
    let active = 0;
    let unfiled = 0;
    let archived = 0;
    for (const folio of folios) {
      if (folio.archived) {
        archived += 1;
      } else {
        active += 1;
        if (!folio.folderId) {
          unfiled += 1;
        }
      }
    }
    return { all: active, unfiled, archived };
  }, [folios]);

  const courseCodes = useMemo(() => {
    const seen = new Set<string>();
    for (const folio of folios) {
      if (!folio.archived && folio.courseCode) {
        seen.add(folio.courseCode);
      }
    }
    return Array.from(seen);
  }, [folios]);

  const filteredFolios = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return folios.filter((folio) => {
      if (selectedCourse === 'ARCHIVED') {
        if (!folio.archived) return false;
      } else {
        if (folio.archived) return false;
        if (selectedCourse === 'UNFILED') {
          if (folio.folderId) return false;
        } else if (selectedCourse.startsWith('FOLDER:')) {
          const targetFolderId = selectedCourse.slice('FOLDER:'.length);
          if (folio.folderId !== targetFolderId) return false;
        } else if (selectedCourse !== 'ALL' && folio.courseCode !== selectedCourse) {
          return false;
        }
      }

      if (!normalized) return true;
      return (
        folio.courseCode.toLowerCase().includes(normalized) ||
        folio.fileName.toLowerCase().includes(normalized) ||
        folio.highlightSnippet.toLowerCase().includes(normalized) ||
        folio.documentTitle.toLowerCase().includes(normalized) ||
        folio.courseTag.toLowerCase().includes(normalized) ||
        folio.paragraphs.some((p) => p.toLowerCase().includes(normalized))
      );
    });
  }, [folios, query, selectedCourse]);

  const resetFilters = () => {
    setQuery('');
    setSelectedCourse('ALL');
  };

  return {
    query,
    setQuery,
    selectedCourse,
    setSelectedCourse,
    filteredFolios,
    courseCodes,
    counts,
    resetFilters,
  };
}

export const useFilter = useFolioFilter;
