import { User, Car, Package, HelpCircle } from "lucide-react";

export function EntityIcon({ type, className = "w-4 h-4" }: { type: string; className?: string }) {
  switch (type) {
    case "person":
      return <User className={className} />;
    case "vehicle":
      return <Car className={className} />;
    case "object":
      return <Package className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
}
