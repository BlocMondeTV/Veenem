import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ className = "", showLabel = false }) => {
  const { theme, toggleTheme, isDark } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      type="button"
      className={`relative inline-flex items-center justify-center gap-1.5 p-2 rounded-xl transition-all duration-200 cursor-pointer select-none border ${
        isDark
          ? "bg-stone-900 border-stone-700 text-[#FCD116] hover:bg-stone-800 hover:border-stone-600 shadow-xs"
          : "bg-stone-100 border-stone-200 text-stone-700 hover:bg-stone-200 hover:text-stone-900 shadow-2xs"
      } ${className}`}
      title={isDark ? "Activer le mode clair" : "Activer le mode sombre"}
      aria-label={isDark ? "Activer le mode clair" : "Activer le mode sombre"}
    >
      <div className="relative w-4 h-4 flex items-center justify-center">
        {isDark ? (
          <Sun className="w-4 h-4 transition-transform duration-300 rotate-0 scale-100 text-[#FCD116]" />
        ) : (
          <Moon className="w-4 h-4 transition-transform duration-300 rotate-0 scale-100 text-stone-700" />
        )}
      </div>

      {showLabel && (
        <span className="text-xs font-semibold">
          {isDark ? "Mode clair" : "Mode sombre"}
        </span>
      )}
    </button>
  );
};
