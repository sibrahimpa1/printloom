import {
  BookOpen, CalendarCheck, NotebookPen, FilePenLine, Compass, CalendarDays, MailOpen, Feather, ListChecks, SquareCheck, ChefHat,
  Salad, Dumbbell, GraduationCap, Image, Wallet, Heart, Plane, Briefcase, Megaphone, Puzzle, Presentation, PiggyBank, TrendingDown,
  Target, ChartColumn, CalendarCheck2, Receipt, FileText, type LucideProps,
} from "lucide-react";

// Explicit map (instead of `import *`) keeps unused icons out of the client bundle.
const ICONS: Record<string, React.ComponentType<LucideProps>> = {
  "book-open": BookOpen, "calendar-check": CalendarCheck, "notebook-pen": NotebookPen, "file-pen-line": FilePenLine, compass: Compass,
  "calendar-days": CalendarDays, "mail-open": MailOpen, feather: Feather, "list-checks": ListChecks, "square-check": SquareCheck,
  "chef-hat": ChefHat, salad: Salad, dumbbell: Dumbbell, "graduation-cap": GraduationCap, image: Image, wallet: Wallet, heart: Heart,
  plane: Plane, briefcase: Briefcase, megaphone: Megaphone, puzzle: Puzzle, presentation: Presentation, "piggy-bank": PiggyBank,
  "trending-down": TrendingDown, target: Target, "chart-column": ChartColumn, "calendar-check-2": CalendarCheck2, receipt: Receipt,
};

export function CategoryIcon({ name, className, ...props }: { name: string } & LucideProps) {
  const Icon = ICONS[name] ?? FileText;
  return <Icon className={`shrink-0 ${className ?? ""}`} {...props} />;
}
