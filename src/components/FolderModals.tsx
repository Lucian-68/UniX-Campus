import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  Check,
  FolderOpen,
  FolderPlus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FolioItem, MaterialFolder } from '../types/aura';

export interface FolderNameModalProps {
  readonly open: boolean;
  readonly mode: 'create' | 'rename';
  readonly folder?: MaterialFolder | null;
  readonly onClose: () => void;
  readonly onSave: (name: string, folder?: MaterialFolder | null) => void;
}

export function FolderNameModal({
  open,
  mode,
  folder,
  onClose,
  onSave,
}: Readonly<FolderNameModalProps>) {
  const [name, setName] = useState(folder?.name ?? '');

  useEffect(() => {
    if (open) {
      setName(mode === 'rename' ? folder?.name ?? '' : '');
    }
  }, [folder?.name, mode, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed, folder);
  };

  const modalContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 px-4 pb-safe pt-safe sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="folder-name-modal-title"
        >
          <button
            type="button"
            aria-label="关闭弹窗"
            className="absolute inset-0 cursor-default"
            onClick={onClose}
          />
          <motion.form
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onSubmit={handleSubmit}
            className="liquid-glass-strong relative z-10 w-full max-w-[360px] rounded-monolith border border-specular-border-hot p-5 shadow-monolith"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-secondary/35 bg-secondary/15 text-amber-gold">
                  <FolderPlus className="h-4 w-4" />
                </span>
                <div>
                  <span className="block font-mono text-[10px] tracking-widest text-on-surface-variant uppercase">
                    VAULT DIRECTORY
                  </span>
                  <h2 id="folder-name-modal-title" className="text-sm font-bold text-on-surface">
                    {mode === 'create' ? '新建资料文件夹' : '重命名文件夹'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-surface/60 text-on-surface-variant hover:text-on-surface"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mt-4 block">
              <span className="text-xs font-medium text-on-surface-variant">文件夹名称</span>
              <input
                autoFocus
                name="folderName"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：期末冲刺讲义"
                maxLength={40}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-surface/75 px-3 py-2.5 text-sm text-on-surface placeholder:text-on-surface-muted outline-none focus:border-secondary/60"
              />
            </label>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/15 bg-surface/60 px-4 py-2 text-xs font-medium text-on-surface-variant hover:text-on-surface"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!name.trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-secondary to-amber-gold px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-amber disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                {mode === 'create' ? '创建文件夹' : '保存名称'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

export interface FolderDeleteModalProps {
  readonly folder: MaterialFolder | null;
  readonly fileCount: number;
  readonly onClose: () => void;
  readonly onConfirm: (folder: MaterialFolder) => void;
}

export function FolderDeleteModal({
  folder,
  fileCount,
  onClose,
  onConfirm,
}: Readonly<FolderDeleteModalProps>) {
  useEffect(() => {
    if (!folder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [folder, onClose]);

  const modalContent = (
    <AnimatePresence>
      {folder && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 px-4 pb-safe pt-safe sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="folder-delete-modal-title"
        >
          <button
            type="button"
            aria-label="关闭弹窗"
            className="absolute inset-0 cursor-default"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="liquid-glass-strong relative z-10 w-full max-w-[360px] rounded-monolith border border-primary/35 p-5 shadow-monolith"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 text-primary">
                  <Trash2 className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="folder-delete-modal-title" className="text-sm font-bold text-on-surface">
                    删除文件夹「{folder.name}」？
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                    内含 {fileCount} 份资料将自动移至「未归档」，资料本身与精读记录不会被删除。
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-surface/60 text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/15 bg-surface/60 px-4 py-2 text-xs font-medium text-on-surface-variant hover:text-on-surface"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => onConfirm(folder)}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-on-primary shadow-glow-crimson"
              >
                <Trash2 className="h-3.5 w-3.5" />
                确认删除
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

export interface MaterialActionModalProps {
  readonly folio: FolioItem | null;
  readonly folders: MaterialFolder[];
  readonly onClose: () => void;
  readonly onMoveToFolder: (materialId: string, folderId: string | null) => void;
  readonly onCreateFolderAndMove: (materialId: string, folderName: string) => void;
  readonly onToggleArchive: (materialId: string, archived: boolean) => void;
  readonly onDeleteMaterial: (materialId: string) => void;
}

export function MaterialActionModal({
  folio,
  folders,
  onClose,
  onMoveToFolder,
  onCreateFolderAndMove,
  onToggleArchive,
  onDeleteMaterial,
}: Readonly<MaterialActionModalProps>) {
  const activeFolders = useMemo(() => folders.filter((f) => !f.archived), [folders]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(() =>
    folio?.folderId && activeFolders.some((f) => f.id === folio.folderId)
      ? folio.folderId
      : 'unfiled',
  );
  const [creatingNew, setCreatingNew] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (folio) {
      setSelectedFolderId(
        folio.folderId && activeFolders.some((f) => f.id === folio.folderId)
          ? folio.folderId
          : 'unfiled',
      );
    }
  }, [activeFolders, folio]);

  useEffect(() => {
    if (folio) {
      setCreatingNew(false);
      setNewFolderName('');
      setConfirmDelete(false);
    }
  }, [folio]);

  useEffect(() => {
    if (!folio) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [folio, onClose]);

  const materialId = folio?.materialId || folio?.id || '';

  const handleMoveSave = () => {
    if (!folio) return;
    if (creatingNew) {
      if (!newFolderName.trim()) return;
      onCreateFolderAndMove(materialId, newFolderName.trim());
      if (folio.archived) onToggleArchive(materialId, false);
      onClose();
      return;
    }
    const validFolderId =
      selectedFolderId !== 'unfiled' && activeFolders.some((f) => f.id === selectedFolderId)
        ? selectedFolderId
        : 'unfiled';
    const nextFolder = validFolderId === 'unfiled' ? null : validFolderId;
    onMoveToFolder(materialId, nextFolder);
    if (folio.archived && nextFolder !== null) {
      onToggleArchive(materialId, false);
    }
    onClose();
  };

  const modalContent = (
    <AnimatePresence>
      {folio && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 px-4 pb-safe pt-safe sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="material-action-modal-title"
        >
          <button
            type="button"
            aria-label="关闭弹窗"
            className="absolute inset-0 cursor-default"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="liquid-glass-strong relative z-10 w-full max-w-[360px] rounded-monolith border border-specular-border-hot p-5 shadow-monolith"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-[10px] tracking-widest text-cyan-aurora uppercase">
                  {folio.courseCode} · 卷宗整理
                </span>
                <h2
                  id="material-action-modal-title"
                  className="mt-0.5 truncate text-sm font-bold text-on-surface"
                >
                  {folio.fileName}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-surface/60 text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!confirmDelete ? (
              <div className="mt-4 space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs text-on-surface-variant">
                    <span className="inline-flex items-center gap-1.5">
                      <FolderOpen className="h-3.5 w-3.5 text-secondary" />
                      归属文件夹
                    </span>
                    <button
                      type="button"
                      onClick={() => setCreatingNew((v) => !v)}
                      className="font-mono text-[11px] text-cyan-aurora hover:underline"
                    >
                      {creatingNew ? '选择已有文件夹' : '+ 新建并移入'}
                    </button>
                  </div>

                  {creatingNew ? (
                    <input
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="输入新文件夹名称..."
                      className="w-full rounded-xl border border-cyan-aurora/40 bg-surface/75 px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none"
                    />
                  ) : (
                    <select
                      aria-label="选择目标文件夹"
                      value={selectedFolderId}
                      onChange={(e) => setSelectedFolderId(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-surface/85 px-3 py-2 text-xs text-on-surface outline-none focus:border-secondary/60"
                    >
                      <option value="unfiled">未归档资料（根目录）</option>
                      {activeFolders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {folio.archived && (
                    <p className="mt-1 text-[11px] text-amber-gold">
                      移入文件夹时将自动取消归档状态。
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleArchive(materialId, !folio.archived);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-aurora/35 bg-emerald-aurora/12 px-3 py-1.5 text-[11px] font-medium text-emerald-aurora"
                  >
                    {folio.archived ? (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        恢复至活跃
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" />
                        归档资料
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/12 px-3 py-1.5 text-[11px] font-medium text-primary"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除资料
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full border border-white/15 bg-surface/60 px-4 py-2 text-xs font-medium text-on-surface-variant"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleMoveSave}
                    disabled={creatingNew && !newFolderName.trim()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-secondary to-amber-gold px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-amber disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    保存整理
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="rounded-2xl border border-primary/35 bg-primary/10 p-3 text-xs leading-relaxed text-on-surface/90">
                  确认删除「{folio.fileName}」？此操作无法撤销，关联待办与待审提案将同步清理。
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-full border border-white/15 bg-surface/60 px-4 py-2 text-xs font-medium text-on-surface-variant"
                  >
                    返回
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteMaterial(materialId);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-on-primary shadow-glow-crimson"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    确认永久删除
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
