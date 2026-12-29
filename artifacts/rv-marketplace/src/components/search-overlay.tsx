import { useEffect } from "react";
import { useLocation } from "wouter";
import { InventorySearch } from "./inventory-search";
import { defaultShopFilters, parseShopSearch } from "@/lib/shop-state";
import { interpretShopInput, inventoryUrl } from "@/lib/shop-intent";
import { X } from "lucide-react";

interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SearchOverlay({ isOpen, onClose }: SearchOverlayProps) {
  const [, navigate] = useLocation();

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (isOpen) window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[10vh] overflow-auto" onClick={onClose}>
      <div className="bg-card rounded-2xl shadow-2xl w-full max-w-2xl mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#07131D] p-4">
          <button className="mb-2 ml-auto block p-1 text-white" aria-label="Close search" onClick={onClose}><X size={20}/></button>
          <InventorySearch focus filters={parseShopSearch(window.location.search)} onSearch={onClose}/>
        </div>
        <div className="px-6 py-4">
          <p className="text-xs text-muted-foreground mb-3">Popular searches</p>
          <div className="flex flex-wrap gap-2">
            {["Class B Van", "Airstream", "Winnebago", "Fifth Wheel", "Travel Trailer", "Thor"].map((term) => (
              <button
                key={term}
                onClick={() => {
                  navigate(inventoryUrl(interpretShopInput(term) ?? defaultShopFilters()));
                  onClose();

                }}
                className="px-3 py-1.5 rounded-full bg-muted text-sm text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
