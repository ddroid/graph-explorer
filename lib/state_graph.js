module.exports = state_graph

const file_type_map = {
  html: 'html-file',
  htm: 'html-file',
  js: 'js-file',
  mjs: 'js-file',
  cjs: 'js-file',
  css: 'css-file',
  json: 'json-file'
}

function state_graph ({ root, entries } = {}) {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return {}

  const root_id = (typeof root === 'string' && root in entries)
    ? root
    : ('/' in entries ? '/' : null)
  if (!root_id) return {}

  const { key_map, reverse_map } = build_key_maps(entries, root_id)
  const index = index_state_entries(entries, key_map)
  const graph = {}

  for (const [state_id, entry] of Object.entries(entries)) {
    const graph_key = key_map[state_id]
    if (!graph_key) continue

    if (index.dataset_ids.has(state_id)) {
      graph[graph_key] = build_dataset_entry(state_id, graph_key, entry, key_map, index)
    } else if (index.file_ids.has(state_id)) {
      graph[graph_key] = build_file_entry(state_id, graph_key, entry, key_map, reverse_map, index)
    } else {
      graph[graph_key] = build_node_entry(state_id, graph_key, root_id, entry, key_map)
    }
  }

  return graph
}

function build_key_maps (entries, root_id) {
  const key_map = {}
  const reverse_map = {}
  const used = new Set(['/'])

  key_map[root_id] = '/'
  reverse_map['/'] = root_id

  for (const [state_id, entry] of Object.entries(entries)) {
    if (state_id === root_id) continue
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue

    let candidate = state_id.replace(/\|/g, '_')
    if (!candidate || candidate === '/') candidate = '_entry'
    if (used.has(candidate)) {
      let suffix = 1
      while (used.has(`${candidate}_${suffix}`)) suffix++
      candidate = `${candidate}_${suffix}`
    }
    used.add(candidate)
    key_map[state_id] = candidate
    reverse_map[candidate] = state_id
  }

  return { key_map, reverse_map }
}

function index_state_entries (entries, key_map) {
  const active_datasets = new Set()
  const dataset_ids = new Set()
  const dataset_owner = {}
  const file_datasets = {}

  for (const [state_id, entry] of Object.entries(entries)) {
    if (!key_map[state_id]) continue
    if (Array.isArray(entry.files)) {
      dataset_ids.add(state_id)
      if (entry.node_id && key_map[entry.node_id]) dataset_owner[state_id] = entry.node_id
      for (const file_id of entry.files) {
        if (!key_map[file_id]) continue
        if (!file_datasets[file_id]) file_datasets[file_id] = []
        if (!file_datasets[file_id].includes(state_id)) file_datasets[file_id].push(state_id)
      }
    }
    if (Array.isArray(entry.drive)) {
      for (const ds_id of entry.drive) {
        if (!key_map[ds_id]) continue
        dataset_ids.add(ds_id)
        if (!dataset_owner[ds_id]) dataset_owner[ds_id] = state_id
      }
    }
    if (Array.isArray(entry.inputs)) {
      for (const ds_id of entry.inputs) {
        if (!key_map[ds_id]) continue
        dataset_ids.add(ds_id)
        active_datasets.add(ds_id)
        if (!dataset_owner[ds_id]) dataset_owner[ds_id] = state_id
      }
    }
  }

  return {
    active_datasets,
    dataset_ids,
    dataset_owner,
    file_datasets,
    file_ids: new Set(Object.keys(file_datasets))
  }
}

function build_node_entry (state_id, graph_key, root_id, entry, key_map) {
  const child_subs = map_unique_keys(entry.subs, key_map, graph_key)
  const drive_list = [
    ...(Array.isArray(entry.drive) ? entry.drive : []),
    ...(Array.isArray(entry.inputs) ? entry.inputs : [])
  ]
  const drive_subs = map_unique_keys(drive_list, key_map, graph_key)
  const subs = unique_list([...child_subs, ...drive_subs])
  const hubs = state_id === root_id ? [] : map_unique_keys(entry.hubs, key_map, graph_key)

  return {
    id: state_id,
    kind: 'node',
    name: format_node_name(state_id, entry.name),
    type: state_id === root_id ? 'root' : 'folder',
    state_type: entry.type || null,
    active: true,
    subs,
    hubs
  }
}

function build_dataset_entry (state_id, graph_key, entry, key_map, index) {
  const is_active = index.active_datasets.has(state_id)
  const ds_type = entry.xtype || entry.type || 'dataset'
  const ds_name = entry.name || 'default'
  const owner_id = index.dataset_owner[state_id] || null
  const hubs = owner_id && key_map[owner_id] && key_map[owner_id] !== graph_key
    ? [key_map[owner_id]]
    : []

  return {
    id: state_id,
    kind: 'dataset',
    name: is_active ? `${ds_type}/${ds_name} *` : `${ds_type}/${ds_name}`,
    type: 'folder',
    state_type: entry.type || ds_type,
    xtype: entry.xtype || ds_type,
    dataset_name: ds_name,
    node_id: owner_id,
    active: is_active,
    subs: map_unique_keys(entry.files, key_map, graph_key),
    hubs
  }
}

function build_file_entry (state_id, graph_key, entry, key_map, reverse_map, index) {
  const file_name = entry.name || state_id
  const hubs = map_unique_keys(index.file_datasets[state_id], key_map, graph_key)
  const active = hubs.some(hub_key => index.active_datasets.has(reverse_map[hub_key]))
  const out = {
    id: state_id,
    kind: 'file',
    name: file_name,
    type: map_file_type(entry.type, file_name),
    state_type: entry.type || null,
    raw: entry.raw,
    active,
    subs: [],
    hubs
  }
  if (entry.$ref !== undefined) out.$ref = entry.$ref
  if (entry.filepath !== undefined) out.filepath = entry.filepath
  return out
}

function format_node_name (state_id, name) {
  const label = name || state_id
  const match = state_id.match(/:(\d+)$/)
  if (match && !label.endsWith(`:${match[1]}`)) return `${label}:${match[1]}`
  return label
}

function map_file_type (ext, file_name) {
  const raw_ext = (ext || String(file_name || '').split('.').pop() || '').toLowerCase()
  return file_type_map[raw_ext] || 'file'
}

function map_unique_keys (ids, key_map, self_key) {
  if (!Array.isArray(ids)) return []
  const result = []
  for (const id of ids) {
    const mapped = key_map[id]
    if (mapped && mapped !== self_key && !result.includes(mapped)) result.push(mapped)
  }
  return result
}

function unique_list (items) {
  const result = []
  for (const item of items) {
    if (!result.includes(item)) result.push(item)
  }
  return result
}
