import { useEffect } from "react";
import { kindOf } from "../../src/components/product-list";
import { TemplateList } from "../../src/components/template-list";
import { copyTemplateAction } from "../actions";
import { templates } from "../seed";

export default function Templates({ kind: raw }: { kind?: string }) {
  const kind = kindOf(raw);
  useEffect(() => { document.title = "Templates · Printloom"; }, []);
  return <TemplateList templates={templates().filter((t) => !kind || t.kind === kind).map((t) => ({ ...t, id: t.slug }))} kind={kind} premiumOk use={copyTemplateAction} />;
}
