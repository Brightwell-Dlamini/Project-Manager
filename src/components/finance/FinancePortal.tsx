import React from 'react';
import { FinanceView } from './FinanceView';
import type { Profile, Project } from '../../types/domain';

/**
 * Finance desk shell — commercial finance for project work.
 * Patterns from UmhlabaWami_2.0 FinancePortal adapted to SM3 project model.
 * Proptech rent-roll is intentionally omitted here.
 */
export function FinancePortal({
  currentUser,
  projects,
}: {
  currentUser: Profile;
  projects: Project[];
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-5 shadow-lg">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-100/90">
          Commercial finance desk
        </div>
        <h2 className="font-display text-xl font-semibold mt-1">
          Quotes, orders, invoices & expenses
        </h2>
        <p className="text-xs text-emerald-100/80 mt-1 max-w-2xl">
          Project-linked commercial documents, client records, payments and aging —
          internal staff only. External project clients never see this module.
        </p>
      </div>
      <FinanceView currentUser={currentUser} projects={projects} />
    </div>
  );
}
