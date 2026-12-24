import { motion } from 'motion/react';
import { ArrowLeft, FileWarning } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { DarkroomPaperSheet } from '../components/DarkroomPaperSheet';
import { useAuraActions, useAuraWorkspace } from '../state/useAuraStore';

export interface DarkroomReaderPageProps {
  readonly className?: string;
}

export function DarkroomReaderPage({ className = '' }: Readonly<DarkroomReaderPageProps>) {
  const { id } = useParams();
  const workspace = useAuraWorkspace();
  const actions = useAuraActions();
  const { folios, tasks } = workspace;

  const folio = id ? folios.find((f) => f.id === id) : undefined;

  if (!folio) {
    return (
      <motion.section
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.25 }}
        data-testid="darkroom-not-found"
        className={`flex min-h-[100dvh] flex-col justify-between px-4 pt-safe pb-safe ${className}`}
      >
        <div className="pt-2">
          <Link
            to="/vault"
            className="liquid-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-on-surface"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回资料匣
          </Link>
        </div>

        <div className="liquid-glass-strong mx-auto my-auto w-full max-w-[340px] rounded-monolith border border-primary/30 p-6 text-center shadow-monolith">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/40 bg-primary/15 text-primary">
            <FileWarning className="h-6 w-6" />
          </div>
          <h1 className="mt-3 font-display text-base font-bold text-on-surface">
            未找到该档案原件
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant">
            卷宗标识「{id || '未指定'}」不存在或已被移除，请返回资料匣重新选择卷宗。
          </p>
          <Link
            to="/vault"
            className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-secondary to-amber-gold px-5 py-2.5 text-xs font-bold text-on-secondary shadow-glow-amber"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回资料匣
          </Link>
        </div>

        <div className="h-4" />
      </motion.section>
    );
  }

  const linkedTasks = tasks.filter(
    (t) => !t.archived && (t.materialId === folio.materialId || t.materialId === folio.id),
  );

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className={className}
    >
      <DarkroomPaperSheet
        key={folio.id}
        folio={folio}
        linkedTasks={linkedTasks}
        onUpdateParagraph={actions.updateDarkroomParagraph}
        onVerifySync={actions.verifyCitationAndSync}
        onToggleTaskNode={actions.toggleTaskNode}
      />
    </motion.section>
  );
}
