import type { DocSpec } from "@/lib/doc/types";
import { DocThumb } from "./thumbs";

export const SCENES = { bound: "Bound", hung: "Wall", board: "Clipboard", frame: "Framed", post: "Post", fan: "Pages" } as const;
export type Scene = keyof typeof SCENES;

const BOARD = ["checklist", "habit-tracker", "worksheet", "fitness-plan", "kids-activity", "meal-planner"];
/** How a kind of product is usually used once it is printed. */
export const sceneFor = (category: string): Scene => (category === "calendar" ? "hung" : category === "invitation" ? "post" : category === "printable-wall-art" ? "frame" : BOARD.includes(category) ? "board" : "bound");

/** A document as the object it becomes. The pages are the real ones. */
export function Mockup({ spec, scene, width }: { spec: DocSpec; scene: Scene; width: number }) {
  if (scene === "fan") return <span className="mock mock-fan">{[2, 1, 0].filter((i) => i < spec.pages.length).map((i) => <DocThumb key={i} spec={spec} page={i} width={width} />)}</span>;
  return <span className={`mock mock-${scene}`} style={{ "--w": `${width}px` } as React.CSSProperties}><DocThumb spec={spec} width={width} /></span>;
}

export const Laptop = ({ children }: { children: React.ReactNode }) => <span className="mock mock-laptop"><div>{children}</div></span>;
