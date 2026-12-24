import { Component, lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { DemoTag } from "../src/components/demo-data";
import { Shell } from "../src/components/shell";
import "./demo.css";
import { reset, start } from "./backend";
import { go, replace, useAddress, useVersion } from "./router";
import { FIRST } from "./seed";

const Editor = lazy(() => import("./screens/editor"));
const Products = lazy(() => import("./screens/products"));
const Templates = lazy(() => import("./screens/templates"));
const New = lazy(() => import("./screens/new"));

function Tools() {
  const startOver = async () => {
    if (!confirm("Bring back the demo products? Your changes in this browser will be lost.")) return;
    await reset();
    location.reload();
  };
  return <><DemoTag /><button type="button" className="btn btn-ghost btn-sm" onClick={startOver}>Reset demo</button></>;
}

function Screen() {
  const { pathname: path, searchParams } = useAddress(), version = useVersion();
  const editing = /^\/app\/projects\/([^/]+)$/.exec(path)?.[1];
  const known = editing || ["/app", "/app/new", "/app/templates"].includes(path);
  useEffect(() => { if (path === "/") replace(`/app/projects/${FIRST}`); }, [path]);
  if (path === "/") return null;
  if (editing) return <Editor key={editing} id={editing} mode={searchParams.get("mode") ?? undefined} />;
  const query = Object.fromEntries(searchParams);
  return (
    <Shell account={false} tools={<Tools />}>
      {path === "/app" && <Products query={query} version={version} />}
      {path === "/app/templates" && <Templates kind={query.kind} />}
      {path === "/app/new" && <New category={query.category} />}
      {!known && <div className="card mx-auto mt-10 grid max-w-md justify-items-center gap-5 !py-14 text-center"><h1 className="title">Page not found</h1><a className="btn btn-primary" href="#/app">Products</a></div>}
    </Shell>
  );
}

class Guard extends Component<{ children: React.ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="card mx-auto mt-16 grid max-w-md justify-items-center gap-5 !py-14 text-center"><h1 className="title">Something went wrong</h1><button type="button" className="btn btn-primary" onClick={() => location.reload()}>Try again</button></div>;
  }
}

/** The product search is a plain form that asks the server for a new page. Here it changes the address instead. */
document.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  if (e.defaultPrevented || !form.querySelector("input[type=search]")) return;
  e.preventDefault();
  go(`/app?${new URLSearchParams(new FormData(form) as never)}`);
});

function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => { start().then(() => setReady(true), setError); }, []);
  if (error) throw error;
  return ready ? <Suspense><Screen /></Suspense> : null;
}

createRoot(document.getElementById("root")!).render(<Guard><App /></Guard>);
