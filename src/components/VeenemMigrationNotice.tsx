import React, { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, ShieldCheck } from "lucide-react";
import { runVeenemMigration, VEENEM_APP_VERSION, VEENEM_DISPLAY_VERSION } from "../utils/veenemMigration";

interface VeenemMigrationNoticeProps {
  silent?: boolean;
}

export const VeenemMigrationNotice: React.FC<VeenemMigrationNoticeProps> = ({ silent = false }) => {
  const [showNotice, setShowNotice] = useState(false);
  const [migrationDone, setMigrationDone] = useState(false);

  useEffect(() => {
    const executedKey = `veenem_migration_notice_shown_${VEENEM_APP_VERSION}`;
    const alreadyShown = localStorage.getItem(executedKey);

    runVeenemMigration().then((result) => {
      if (result.migrated && !alreadyShown) {
        if (silent) {
          localStorage.setItem(executedKey, "true");
          return;
        }
        setShowNotice(true);
        setTimeout(() => {
          setMigrationDone(true);
          setTimeout(() => {
            setShowNotice(false);
            localStorage.setItem(executedKey, "true");
          }, 3500);
        }, 1500);
      }
    });
  }, [silent]);

  if (silent || !showNotice) return null;

  return (
    <aside aria-label="Notification de mise à jour" className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl bg-stone-900/95 border border-amber-500/40 p-4 text-white shadow-2xl backdrop-blur-md animate-in slide-in-from-bottom-4 duration-300">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-xl bg-[#EF2B2D]/20 text-[#FCD116] border border-[#EF2B2D]/40 flex-shrink-0">
          {migrationDone ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          ) : (
            <Sparkles className="w-5 h-5 animate-pulse text-[#FCD116]" />
          )}
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black tracking-wide text-white uppercase">
              VEENEM — BlocMonde TV 26
            </span>
            <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-500/30">
              v{VEENEM_DISPLAY_VERSION}
            </span>
          </div>
          <p className="text-xs text-stone-200 font-medium">
            {migrationDone
              ? "Bienvenue sur VEENEM ! Votre environnement est à jour."
              : "Mise à jour de VEENEM en cours…"}
          </p>
          <p className="text-[11px] text-stone-400 flex items-center gap-1 pt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Votre compte et vos données sont conservés.</span>
          </p>
        </div>
      </div>
    </aside>
  );
};
