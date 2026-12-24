import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { DynamicIslandStatus } from '../components/DynamicIslandStatus';
import { SwipeDeck3D } from '../components/SwipeDeck3D';
import { TaskLedgerPanel } from '../components/TaskLedgerPanel';
import { useAuraActions, useAuraWorkspace } from '../state/useAuraStore';
import { getLastNavDirection } from '../utils/navDirection';

export interface DeckReviewPageProps {
  readonly className?: string;
}

export function DeckReviewPage({ className = '' }: Readonly<DeckReviewPageProps>) {
  const reducedMotion = useReducedMotion();
  const [navDir] = useState(() => getLastNavDirection('/'));
  const workspace = useAuraWorkspace();
  const actions = useAuraActions();
  const { proposals, days, tasks, totalInitialProposals, resolvedCount } = workspace;

  const currentProposal = proposals[0];
  const computedTotal = Math.max(totalInitialProposals, resolvedCount + proposals.length);
  const currentStep =
    proposals.length > 0 ? Math.min(computedTotal, resolvedCount + 1) : computedTotal;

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
        <DynamicIslandStatus
          currentIndex={currentStep}
          totalCount={computedTotal}
          title={currentProposal ? currentProposal.shortIslandTitle : '审阅流队列已清空'}
          confidence={currentProposal ? currentProposal.confidence : 100}
        />

        <SwipeDeck3D
          proposals={proposals}
          days={days}
          tasks={tasks}
          onConfirm={actions.confirmProposal}
          onDismiss={actions.dismissProposal}
          onUpdateTime={actions.editProposal}
          onReset={actions.resetProposals}
        />

        <TaskLedgerPanel
          tasks={tasks}
          onToggleTaskNode={actions.toggleTaskNode}
          onArchiveTask={actions.archiveTask}
          onRestoreTask={actions.restoreTask}
          onSubmitFeedback={actions.submitTaskFeedback}
        />
      </div>
    </motion.section>
  );
}
