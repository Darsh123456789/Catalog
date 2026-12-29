import type { Catalog } from "@/types/database";

export const CATALOG_COLUMNS = "id, user_id, title, description, is_private, opens_at, kind, color";

export const isSealed = (catalog: Pick<Catalog, "opens_at">) =>
  catalog.opens_at !== null && Date.parse(catalog.opens_at) > Date.now();
