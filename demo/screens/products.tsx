import { useEffect, useState } from "react";
import { PER_PAGE, ProductList, readQuery } from "../../src/components/product-list";
import { api } from "../backend";

type Found = Awaited<ReturnType<typeof api.products>>;

export default function Products({ query: raw, version }: { query: Record<string, string>; version: number }) {
  const query = readQuery(raw), { q, kind, page } = query;
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => { document.title = "Products · Printloom"; }, []);
  useEffect(() => {
    let live = true;
    void api.products({ q, kind }).then((f) => live && setFound(f));
    return () => { live = false; };
  }, [q, kind, version]);
  if (!found) return null;
  return <ProductList key={q} query={query} rows={found.rows.slice((page - 1) * PER_PAGE, page * PER_PAGE)} total={found.rows.length} all={found.all} />;
}
