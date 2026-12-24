import { motion, useReducedMotion } from 'motion/react';
import {
  ChevronRight,
  FolderOpen,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderDeleteModal,
  FolderNameModal,
  MaterialActionModal,
} from '../components/FolderModals';
import { RollingNumber } from '../components/RollingNumber';
import { WalletFolioFan } from '../components/WalletFolioFan';
import { useFolioFilter } from '../hooks/useFilter';
import { useAuraActions, useAuraWorkspace } from '../state/useAuraStore';
import type { FolioItem, MaterialFolder } from '../types/aura';
import { setFolioMorphOrigin } from '../utils/morphHandoff';
import { getLastNavDirection } from '../utils/navDirection';
import { triggerSensory } from '../utils/sensory';

export interface WalletVaultPageProps {
  readonly className?: string;
}

function dotClassForCourse(code: string): string {
  if (/STAT|随机/i.test(code)) return 'bg-cyan-aurora';
  if (/ECON|宏观/i.test(code)) return 'bg-secondary';
  if (/CS|算法/i.test(code)) return 'bg-violet-aurora';
  if (/MATH|实变|高数/i.test(code)) return 'bg-primary';
  return 'bg-emerald-aurora';
}

const NODE_COORDS = [
  { cx: 20, cy: 20, fallbackColor: '#06B6D4' },
  { cx: 52, cy: 22, fallbackColor: '#F5A623' },
  { cx: 50, cy: 50, fallbackColor: '#10B981' },
  { cx: 20, cy: 48, fallbackColor: '#FF5E3A' },
];

function colorForAccent(accent: FolioItem['accent']): string {
  switch (accent) {
    case 'cyan':
      return '#06B6D4';
    case 'amber':
      return '#F5A623';
    case 'violet':
      return '#8B5CF6';
    case 'crimson':
      return '#FF5E3A';
  }
}

export function WalletVaultPage({ className = '' }: Readonly<WalletVaultPageProps>) {
  const reducedMotion = useReducedMotion();
  const [navDir] = useState(() => getLastNavDirection('/vault'));
  const workspace = useAuraWorkspace();
  const actions = useAuraActions();
  const { folios, activeFolioId, folders } = workspace;
  const {
    query,
    setQuery,
    selectedCourse,
    setSelectedCourse,
    filteredFolios,
    courseCodes,
    counts,
    resetFilters,
  } = useFolioFilter(folios);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [folderDialog, setFolderDialog] = useState<{
    mode: 'create' | 'rename';
    folder?: MaterialFolder | null;
  } | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<MaterialFolder | null>(null);
  const [managingFolio, setManagingFolio] = useState<FolioItem | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (typeof window !== 'undefined' && !window.location.hash.startsWith('#/vault')) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resolvedActiveId = filteredFolios.some((f) => f.id === activeFolioId)
    ? activeFolioId
    : filteredFolios[filteredFolios.length - 1]?.id ?? '';

  const activeFolders = folders.filter((fl) => !fl.archived);
  const activeFolios = folios.filter((f) => !f.archived);
  const totalExtracted = activeFolios.reduce((acc, f) => acc + f.extractedCount, 0);
  const quickJumpFolios = activeFolios.slice(0, 2);

  const handleSaveFolder = (name: string, targetFolder?: MaterialFolder | null) => {
    if (folderDialog?.mode === 'rename' && targetFolder) {
      actions.renameFolder(targetFolder.id, name);
    } else {
      const created = actions.createFolder(name);
      if (created) {
        setSelectedCourse(`FOLDER:${created.id}`);
      }
    }
    setFolderDialog(null);
  };

  const handleConfirmDeleteFolder = (folder: MaterialFolder) => {
    if (selectedCourse === `FOLDER:${folder.id}`) {
      setSelectedCourse('ALL');
    }
    actions.deleteFolder(folder.id);
    setFolderToDelete(null);
  };

  return (
    <motion.section
      initial={reducedMotion ? false : { opacity: 0.74, scale: 0.982, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      style={{
        transformOrigin: navDir > 0 ? '92% 36%' : navDir < 0 ? '8% 36%' : '50% 36%',
      }}
      className={`flex flex-1 flex-col justify-between px-4 pt-1 pb-dock-safe ${className}`}
    >
      <div>
        {/* Spotlight Search + Create Folder (Floating Liquid Glass Chrome) */}
        <div className="flex items-center gap-2">
          <div className="prism-surface-card flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-full px-3.5 py-2">
            <Search className="h-4 w-4 shrink-0 text-cyan-aurora" />
            <input
              ref={searchInputRef}
              data-testid="vault-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索课程资料..."
              className="min-w-0 flex-1 bg-transparent text-xs text-on-surface placeholder:text-on-surface-variant outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery('')}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-on-surface-variant hover:text-on-surface"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="create-folder-btn"
            onClick={() => setFolderDialog({ mode: 'create' })}
            aria-label="新建资料文件夹"
            className="prism-surface-card inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-secondary/35 px-3.5 py-2 text-xs font-medium text-amber-gold transition-transform active:scale-95"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>新建</span>
          </button>
        </div>

        {/* Course & Status Filter Orbs */}
        <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCourse('ALL')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] transition-all ${
              selectedCourse === 'ALL'
                ? 'border-secondary/50 bg-secondary/15 text-on-surface shadow-glow-amber'
                : 'border-white/10 bg-surface-glass/60 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-cyan-aurora" />
            <span>全部 ({counts.all})</span>
          </button>

          {courseCodes.map((code) => {
            const active = selectedCourse === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedCourse(code)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] transition-all ${
                  active
                    ? 'border-secondary/50 bg-secondary/15 text-on-surface shadow-glow-amber'
                    : 'border-white/10 bg-surface-glass/60 text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${dotClassForCourse(code)}`} />
                <span>{code}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSelectedCourse('UNFILED')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] transition-all ${
              selectedCourse === 'UNFILED'
                ? 'border-cyan-aurora/50 bg-cyan-aurora/15 text-on-surface shadow-glow-cyan'
                : 'border-white/10 bg-surface-glass/60 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span>未归档 ({counts.unfiled})</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedCourse('ARCHIVED')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] transition-all ${
              selectedCourse === 'ARCHIVED'
                ? 'border-emerald-aurora/50 bg-emerald-aurora/15 text-on-surface shadow-glow-emerald'
                : 'border-white/10 bg-surface-glass/60 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span>已归档 ({counts.archived})</span>
          </button>
        </div>

        {/* Folder Orbital Strip */}
        {activeFolders.length > 0 && (
          <div className="no-scrollbar mt-1 flex items-center gap-1.5 overflow-x-auto pb-1.5">
            {activeFolders.map((folder) => {
              const filterKey = `FOLDER:${folder.id}`;
              const active = selectedCourse === filterKey;
              const folderCount = activeFolios.filter((f) => f.folderId === folder.id).length;

              return (
                <div
                  key={folder.id}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-0.5 text-[10.5px] transition-all ${
                    active
                      ? 'border-cyan-aurora/50 bg-cyan-aurora/15 text-on-surface'
                      : 'border-white/10 bg-surface/55 text-on-surface-variant'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCourse(active ? 'ALL' : filterKey)}
                    className="inline-flex items-center gap-1.5 py-0.5"
                  >
                    <FolderOpen className="h-3 w-3 text-amber-gold" />
                    <span className="max-w-[110px] truncate">{folder.name}</span>
                    <span className="font-mono text-[9.5px] text-on-surface-muted tabular-nums">
                      {folderCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`重命名文件夹 ${folder.name}`}
                    onClick={() => setFolderDialog({ mode: 'rename', folder })}
                    className="rounded-full p-1 text-on-surface-muted hover:text-on-surface"
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除文件夹 ${folder.name}`}
                    onClick={() => setFolderToDelete(folder)}
                    className="rounded-full p-1 text-on-surface-muted hover:text-primary"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Apple Wallet 3D Dossier Fan */}
        <div className="mt-1">
          <WalletFolioFan
            folios={filteredFolios}
            totalFoliosCount={activeFolios.length}
            activeFolioId={resolvedActiveId}
            folders={activeFolders}
            onSelectFolio={(id) => actions.selectFolio(id)}
            onManageFolio={(folio) => setManagingFolio(folio)}
            onResetFilter={resetFilters}
          />
        </div>
      </div>

      {/* Knowledge Constellation & Optical Quick-Jump Strip */}
      <div className="mt-2 grid grid-cols-12 gap-2.5">
        <div
          data-testid="constellation-map"
          className="kinetic-glass col-span-5 flex flex-col items-center justify-between rounded-2xl border border-white/12 p-3"
        >
          <svg className="h-16 w-16" viewBox="0 0 72 72" aria-label="知识星图索引">
            <circle
              cx="36"
              cy="36"
              r="24"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeDasharray="3 3"
            />
            <path
              d="M20 20 L52 22 L50 50 L20 48 Z"
              fill="none"
              stroke="rgba(245,166,35,0.4)"
              strokeWidth="1.2"
            />
            <circle cx="36" cy="36" r="3.5" fill="#F8FAFC" />
            {NODE_COORDS.map((coord, idx) => {
              const nodeFolio = activeFolios[idx];
              const fill = nodeFolio ? colorForAccent(nodeFolio.accent) : coord.fallbackColor;
              const isSelected = nodeFolio && nodeFolio.id === resolvedActiveId;
              return (
                <g
                  key={coord.cx + '-' + coord.cy}
                  className={nodeFolio ? 'cursor-pointer' : undefined}
                  onClick={() => {
                    if (nodeFolio) actions.selectFolio(nodeFolio.id);
                  }}
                >
                  {isSelected && (
                    <circle
                      cx={coord.cx}
                      cy={coord.cy}
                      r="7"
                      fill="none"
                      stroke={fill}
                      strokeOpacity="0.55"
                      strokeWidth="1.2"
                    />
                  )}
                  <circle cx={coord.cx} cy={coord.cy} r="4.2" fill={fill} />
                </g>
              );
            })}
          </svg>
          <span className="mt-1 whitespace-nowrap font-mono text-[9.5px] text-on-surface-variant tabular-nums">
            <RollingNumber value={activeFolios.length} /> 卷宗 ·{' '}
            <RollingNumber value={totalExtracted} /> 日程已锚定
          </span>
        </div>

        <div
          data-testid="ocr-quick-jump"
          className="kinetic-glass col-span-7 flex flex-col justify-between rounded-2xl border border-white/12 p-3"
        >
          <span className="font-mono text-[10px] tracking-wider text-on-surface-variant uppercase">
            原文快捷直达
          </span>
          <div className="mt-1.5 space-y-1.5">
            {quickJumpFolios.length > 0 ? (
              quickJumpFolios.map((folio, idx) => (
                <Link
                  key={folio.id}
                  to={`/reader/${folio.id}`}
                  onClick={(e) => {
                    setFolioMorphOrigin(
                      folio.id,
                      e.currentTarget.getBoundingClientRect(),
                      folio.accent,
                    );
                    triggerSensory('morph');
                  }}
                  className={`flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-surface/65 px-2.5 py-2 text-[11px] font-medium text-on-surface transition-colors ${
                    idx === 0 ? 'hover:border-secondary/45' : 'hover:border-cyan-aurora/45'
                  }`}
                >
                  <span className="truncate">
                    {folio.courseCode} · {folio.highlightPage}
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 ${
                      idx === 0 ? 'text-secondary' : 'text-cyan-aurora'
                    }`}
                  />
                </Link>
              ))
            ) : (
              <Link
                to="/portal"
                className="flex items-center justify-between rounded-xl border border-white/10 bg-surface/65 px-2.5 py-2 text-[11px] font-medium text-cyan-aurora"
              >
                <span>导入首份资料以开启跃迁</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>

      <FolderNameModal
        open={Boolean(folderDialog)}
        mode={folderDialog?.mode ?? 'create'}
        folder={folderDialog?.folder}
        onClose={() => setFolderDialog(null)}
        onSave={handleSaveFolder}
      />

      <FolderDeleteModal
        folder={folderToDelete}
        fileCount={
          folderToDelete
            ? activeFolios.filter((f) => f.folderId === folderToDelete.id).length
            : 0
        }
        onClose={() => setFolderToDelete(null)}
        onConfirm={handleConfirmDeleteFolder}
      />

      <MaterialActionModal
        folio={managingFolio}
        folders={folders}
        onClose={() => setManagingFolio(null)}
        onMoveToFolder={(materialId, folderId) =>
          actions.moveMaterialToFolder(materialId, folderId)
        }
        onCreateFolderAndMove={(materialId, folderName) => {
          const created = actions.createFolder(folderName);
          if (created) {
            actions.moveMaterialToFolder(materialId, created.id);
          }
        }}
        onToggleArchive={(materialId, archived) =>
          actions.archiveMaterial(materialId, archived)
        }
        onDeleteMaterial={(materialId) => actions.deleteMaterial(materialId)}
      />
    </motion.section>
  );
}
