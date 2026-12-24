import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { IntakePortalHub } from '../components/IntakePortalHub';
import { PlannerCockpit } from '../components/PlannerCockpit';
import { useAuraActions, useAuraWorkspace } from '../state/useAuraStore';
import { getLastNavDirection } from '../utils/navDirection';

export interface PortalAuditPageProps {
  readonly className?: string;
}

export function PortalAuditPage({ className = '' }: Readonly<PortalAuditPageProps>) {
  const reducedMotion = useReducedMotion();
  const [navDir] = useState(() => getLastNavDirection('/portal'));
  const workspace = useAuraWorkspace();
  const actions = useAuraActions();
  const { reconcileDiffs, folders, materials } = workspace;

  return (
    <motion.section
      initial={reducedMotion ? false : { opacity: 0.74, scale: 0.982, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      style={{
        transformOrigin: navDir > 0 ? '92% 36%' : navDir < 0 ? '8% 36%' : '50% 36%',
      }}
      className={`flex flex-1 flex-col gap-3 px-4 pt-1 pb-dock-safe ${className}`}
    >
      <IntakePortalHub
        reconcileDiffs={reconcileDiffs}
        folders={folders}
        onUploadFile={actions.triggerIntakeUpload}
        onParseText={actions.parseTextIntake}
      />

      <PlannerCockpit
        materials={materials}
        onRunPlanner={actions.runPlanner}
        onRunChat={actions.runChat}
      />
    </motion.section>
  );
}
