import { UserFacingError } from "../src/lib/ai/brief";
import type { generateAction as generate } from "../src/app/app/new/actions";
import type { copyTemplateAction as copy } from "../src/app/app/templates/actions";
import { api } from "./backend";
import { go } from "./router";
import { templates } from "./seed";

/** Browser versions of the app's server actions. */
export const generateAction: typeof generate = async (_, form) => {
  try {
    go(`/app/projects/${await api.make(Object.fromEntries(form.entries()))}`);
    return {};
  } catch (e) {
    if (e instanceof UserFacingError) return { error: e.message };
    throw e;
  }
};

export const copyTemplateAction: typeof copy = async (form) => {
  const t = templates().find((x) => x.slug === form.get("id"));
  if (t) go(`/app/projects/${await api.useTemplate(t)}`);
};
