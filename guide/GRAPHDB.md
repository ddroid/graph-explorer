# GraphDB API

`lib/graphdb.js` is a small in-memory wrapper around a plain `{ [path]: entry }` map.

It is temporary: it exists as the reference contract for `statedb.admin` and for any parent or wrapper that supplies graph data to `graph_explorer`.

## Constructor

```javascript
const graphdb = require('./lib/graphdb')
const db = graphdb(entries)
```

- `entries`: plain object mapping `path` strings to entry objects. Invalid values default to `{}` with a warning.

## Methods

| Method | Arguments | Returns | Notes |
|---|---|---|---|
| `get(path)` | `path: string` | `entry \| null` | Returns `null` if `path` is missing. |
| `has(path)` | `path: string` | `boolean` | `true` when `path` exists in `entries`. |
| `keys()` | none | `string[]` | All entry paths currently stored. |
| `is_empty()` | none | `boolean` | `true` when there are no entries. |
| `root()` | none | `entry \| null` | Shortcut for `get('/')`. |
| `raw()` | none | `{ [path]: entry }` | Returns the underlying entries map. |
| `put(path, entry)` | `path: string`, `entry: object` | `boolean` | Creates or replaces `entries[path]`. Rejects empty/non-string paths, paths containing `\|`, and non-object/array entries (`false`). |
| `delete(path)` | `path: string` | `boolean` | Removes `entries[path]` and strips `path` from remaining entries' `subs` and `hubs`. Returns `false` if invalid, missing, or `'/'` (root is protected). |

## Entry Shape and Constraints

```json
{
  "/": {
    "name": "root",
    "type": "root",
    "subs": ["/code"],
    "hubs": []
  },
  "/code": {
    "name": "code",
    "type": "folder",
    "subs": [],
    "hubs": ["/"]
  }
}
```

- `name` (`string`, optional): display label; falls back to the path key. Used by search.
- `type` (`string`, optional): adds `type-<type>` CSS class on the node element (e.g. `root`, `folder`, `html-file`, `js-file`, `css-file`, `json-file`, `file`).
- `subs` (`string[]`, optional): child entry paths rendered below the node.
- `hubs` (`string[]`, optional): parent/back-link entry paths rendered above the node when expanded.
- **Root key `'/'`**: `graph_explorer` starts rendering from `'/'`. Adapters over other stores (such as STATE) must map their root entry to `'/'`.
- **No `|` in keys**: `graph_explorer` joins hierarchy paths with `|` (for example `|/|/code`) and splits on `|`, so entry keys must not contain `|`.
- Extra fields (such as STATE `id`, `raw`, `active`, `kind`) are preserved on entries and ignored by `graph_explorer`.

## `storage` Protocol Messages

`graph_explorer` does not own graph data. Its `create_db()` proxy calls the parent over the `storage` `net_helper` channel, and the parent answers from its `graphdb` instance (or `statedb.admin` adapter).

### Requests (`graph_explorer` -> parent via `_.storage`)

- `db_get`: `{ path }` -> `db.get(path)`
- `db_has`: `{ path }` -> `db.has(path)`
- `db_is_empty`: `{}` -> `db.is_empty()`
- `db_root`: `{}` -> `db.root()`
- `db_keys`: `{}` -> `db.keys()`
- `db_raw`: `{}` -> `db.raw()`
- `db_put`: `{ path, entry }` -> `db.put(path, entry)`
- `db_delete`: `{ path }` -> `db.delete(path)`

The parent replies with:

```javascript
_.graph_explorer('db_response', { cause: request_msg.head }, { result })
```

Use `{ result: null }` when the database is not ready or the operation is unknown.

### Notifications (parent -> `graph_explorer` via `_.graph_explorer`)

- `db_initialized`: `{ entries }` — tells `graph_explorer` the database is ready for its initial render from `'/'`.
- `db_entries_updated`: `{ updated, added, removed }` — tells `graph_explorer` which base paths changed so it patches affected nodes and expanded subtrees in place without rebuilding from `'/'` or losing expansion, selection, or scroll position.

## STATE Adapter (`lib/state_graph.js`)

`state_graph({ root, entries })` converts a `sdb.admin.get_all()` snapshot into a `graphdb`-compatible map:

- Maps `root` to `'/'`, guarantees no `|` in keys, and drops dangling references.
- Attaches each node's `drive` datasets under `subs` (marking datasets in `inputs` with `active: true` and `*`), attaches each dataset's `files` under `subs`, and links `hubs` back up (`file -> dataset -> owner node`).
- Preserves original STATE `id`, `kind`, `state_type`, `raw`, and `active` fields on entries.
