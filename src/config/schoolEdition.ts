export type SchoolEdition = 'nwpu' | 'buct';

const rawEdition = String(import.meta.env.VITE_SCHOOL_EDITION ?? 'nwpu')
  .trim()
  .toLowerCase();

export const SCHOOL_EDITION: SchoolEdition = rawEdition === 'buct' ? 'buct' : 'nwpu';
export const IS_BUCT_EDITION = SCHOOL_EDITION === 'buct';
export const IS_NWPU_EDITION = SCHOOL_EDITION === 'nwpu';

export interface SchoolEditionMeta {
  readonly edition: SchoolEdition;
  readonly schoolName: string;
  readonly shortCode: string;
  readonly dockLabel: string;
  readonly campusTitle: string;
  readonly campusSubtitle: string;
  readonly authPortalLabel: string;
  readonly authPortalHint: string;
}

export const SCHOOL_META: SchoolEditionMeta = IS_BUCT_EDITION
  ? {
      edition: 'buct',
      schoolName: '北京化工大学',
      shortCode: 'BUCT',
      dockLabel: '北化',
      campusTitle: '北化校园',
      campusSubtitle: '北化专属 · 教务课表与北化在线作业同步',
      authPortalLabel: '北京化工大学统一认证登录（正方教务 + 北化在线）',
      authPortalHint: '支持公网直连与 WebVPN，同步课表/成绩/作业通知',
    }
  : {
      edition: 'nwpu',
      schoolName: '西北工业大学',
      shortCode: 'NWPU',
      dockLabel: '翱翔',
      campusTitle: '翱翔校园',
      campusSubtitle: '西工大专属 · 课表成绩电费自动同步',
      authPortalLabel: '西北工业大学 · 翱翔门户登录',
      authPortalHint: '自动同步课表、GPA 成绩排名、考试与宿舍电费',
    };
