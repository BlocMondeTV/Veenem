import React, { useState } from "react";
import { X, Send, Sparkles, MessageCircle, AlertCircle } from "lucide-react";
import { MEDO_CONFIG, MEDO_SYSTEM_PROMPT } from "../constants";

interface FloatingWidgetProps {
  onQuickAsk: (question: string) => void;
}

export const FloatingWidget: React.FC<FloatingWidgetProps> = ({ onQuickAsk }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [quickQuestion, setQuickQuestion] = useState("");
  const [showCharter, setShowCharter] = useState(false);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuestion.trim()) return;
    onQuickAsk(quickQuestion.trim());
    setQuickQuestion("");
    setIsOpen(false);
  };

  return (
    <>
      {/* Popover Modal / Quick Panel when opened */}
      {isOpen && (
        <div className="fixed bottom-20 right-4 sm:right-6 w-84 sm:w-96 bg-stone-900 text-white rounded-2xl shadow-2xl border border-stone-700 z-50 overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-200">
          <div className="p-4 bg-gradient-to-r from-stone-900 via-stone-850 to-stone-900 border-b border-stone-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-[#EF2B2D] flex items-center justify-center font-bold text-xs text-white shadow-xs">
                🇧🇫
              </div>
              <div>
                <h4 className="text-sm font-black text-white flex items-center gap-1.5">
                  Widget Veenem
                  <span className="text-[10px] font-normal text-[#FCD116] bg-stone-800 px-1.5 py-0.5 rounded">
                    Base44
                  </span>
                </h4>
                <p className="text-[11px] text-stone-400">{MEDO_CONFIG.slogan}</p>
              </div>
            </div>

            <button
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-lg hover:bg-stone-800 text-stone-400 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3 text-xs">
            <div className="bg-stone-950 p-3 rounded-xl border border-stone-800 text-stone-300 leading-relaxed">
              <span className="font-bold text-[#EF2B2D] block mb-1">
                Mission BlocMonde TV 26 :
              </span>
              Informer sur le Burkina Faso et l'AES, vérifier les infox, défendre la souveraineté.
            </div>

            <form onSubmit={handleQuickSubmit} className="space-y-2">
              <label className="block text-[11px] text-stone-400 font-medium">
                Poser une question directe :
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={quickQuestion}
                  onChange={(e) => setQuickQuestion(e.target.value)}
                  placeholder="Posez votre question patriotique..."
                  className="flex-1 bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-hidden focus:border-[#009E49]"
                />
                <button
                  type="submit"
                  disabled={!quickQuestion.trim()}
                  className="px-3 py-2 bg-[#009E49] hover:bg-[#00873e] text-white rounded-lg font-bold disabled:opacity-50 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>

            {showCharter && (
              <div className="p-3 bg-stone-950 rounded-xl border border-stone-850 text-[11px] text-stone-300 space-y-1 animate-in fade-in duration-150">
                <div className="font-bold text-[#FCD116]">{MEDO_CONFIG.slogan}</div>
                <p className="text-stone-400 leading-relaxed">
                  Mission : Informer avec rigueur, classifier les faits (Niveaux 1 à 4), traquer les infox et défendre la souveraineté.
                </p>
                <div className="text-[10px] text-stone-500 italic">« {MEDO_CONFIG.signature} »</div>
              </div>
            )}

            <div className="pt-2 border-t border-stone-800 flex items-center justify-between text-[10px] text-stone-400">
              <button
                type="button"
                onClick={() => setShowCharter(!showCharter)}
                className="text-[#FCD116] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <AlertCircle className="w-3 h-3" />
                {showCharter ? "Masquer la charte" : "Voir la charte Veenem"}
              </button>
              <span>v2.0</span>
            </div>
          </div>
        </div>
      )}

      {/* Floating Button exactly corresponding to the snippet */}
      <div
        id="bmf-floating-widget-btn"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          position: "fixed",
          bottom: "20px",
          right: "20px",
          background: MEDO_CONFIG.colors.red,
          color: "white",
          padding: "12px 20px",
          borderRadius: "50px",
          cursor: "pointer",
          zIndex: 9999,
          fontWeight: "bold",
          boxShadow: "0 4px 15px rgba(0,0,0,0.3)",
        }}
        className="select-none flex items-center gap-2 hover:scale-105 active:scale-95 transition-transform"
        title="Widget Veenem - BlocMonde TV 26"
      >
        <span>🇧🇫 Veenem</span>
        <span className="w-2 h-2 rounded-full bg-[#FCD116] animate-ping" />
      </div>
    </>
  );
};
