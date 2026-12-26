import type { Entry } from "./backend";

export interface TreeItem {
  path: string;
  name: string;
  isFolder: boolean;
  modified: number;
  children: TreeItem[];
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Nests a flat list of paths: folders first, then names in natural order. */
export function buildTree(entries: Entry[]): TreeItem[] {
  const root: TreeItem[] = [];
  const folders = new Map<string, TreeItem>();

  const childrenOf = (path: string): TreeItem[] => {
    if (!path) return root;
    let folder = folders.get(path);
    if (!folder) {
      folder = { path, name: baseName(path), isFolder: true, modified: 0, children: [] };
      folders.set(path, folder);
      childrenOf(parentPath(path)).push(folder);
    }
    return folder.children;
  };

  for (const { path, is_folder, modified } of entries) {
    if (is_folder) childrenOf(path);
    else {
      childrenOf(parentPath(path)).push({
        path,
        name: baseName(path),
        isFolder: false,
        modified,
        children: [],
      });
    }
  }

  const sort = (items: TreeItem[]) => {
    items.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || byName.compare(a.name, b.name));
    items.forEach((item) => sort(item.children));
  };
  sort(root);
  return root;
}

/** Keeps items whose path matches, along with the folders leading to them. */
export function filterTree(items: TreeItem[], query: string): TreeItem[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return items;
  return items.flatMap((item) => {
    if (item.name.toLowerCase().includes(wanted)) return [item];
    const children = filterTree(item.children, query);
    return children.length ? [{ ...item, children }] : [];
  });
}

export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const parentPath = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
