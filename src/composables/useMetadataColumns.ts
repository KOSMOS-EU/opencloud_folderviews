import { computed, ref, unref, watch } from 'vue'
import { Resource, SpaceResource } from '@opencloud-eu/web-client'
import { useClientService, useResourcesStore, useSpacesStore } from '@opencloud-eu/web-pkg'
import { useTypedFolderSchema } from './useTypedFolderSchema'
import { ColumnDef } from './types'

// Metadata columns of the files table, configured per folder type:
// `.views/<type>.viewtype` → "columns" entries with "source": "metadata".
// The folder type comes from the current folder (oy.ftype, else a _type_* file).
// The values travel in the folder listing itself (PROPFIND extra props in the
// om: namespace = user.oc.md.<key>), so there is no request per document.

/** DAV property / extraProps name of a metadata key */
export const metadataPropName = (key: string) => `om:${key}`

/** table field name of a metadata column (no dots or colons) */
export const metadataColumnName = (key: string) => `md-${key.replace(/[^A-Za-z0-9]+/g, '-')}`

export function metadataColumnDefs(columns: unknown): ColumnDef[] {
  if (!Array.isArray(columns)) return []
  return columns.filter(
    (column): column is ColumnDef =>
      !!column && typeof column === 'object' && column.source === 'metadata' && !!column.key
  )
}

const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/

export function formatMetadataValue(value: unknown, column: ColumnDef): string {
  if (value === undefined || value === null || value === '') return ''
  const text = String(value)
  if (column.type === 'date') {
    const match = isoDate.exec(text)
    if (match) return `${match[3]}.${match[2]}.${match[1]}`
  }
  return text
}

export function useMetadataColumns() {
  const clientService = useClientService()
  const resourcesStore = useResourcesStore()
  const spacesStore = useSpacesStore()

  const currentFolder = computed(() => resourcesStore.currentFolder)
  const space = computed(() => {
    const folder = unref(currentFolder)
    if (!folder) return undefined
    return spacesStore.spaces.find((s) => s.id === folder.storageId) as SpaceResource | undefined
  })
  const folderType = computed<string | undefined>(() => {
    const folder = unref(currentFolder) as any
    const ftype = folder?.extraProps?.[metadataPropName('oy.ftype')]
    if (ftype) return String(ftype)
    const typeFile = (resourcesStore.resources || []).find((r) => r.name?.startsWith('_type_'))
    return typeFile?.name ? typeFile.name.substring(6) : undefined
  })
  const { schema } = useTypedFolderSchema(space as any, folderType)
  const columnDefs = computed(() => metadataColumnDefs(unref(schema)?.columns))

  // keys registered as extra DAV properties in this session; a key registered
  // after the listing was loaded needs one extra PROPFIND of the folder
  const registeredKeys = new Set<string>()
  const loadedFor = ref('')

  async function loadMissingValues(folder: Resource, sp: SpaceResource, defs: ColumnDef[]) {
    try {
      const { children } = await clientService.webdav.listFiles(sp, { fileId: folder.fileId }, { depth: 1 })
      const byId = new Map((children || []).map((child) => [child.id, child]))
      for (const resource of resourcesStore.resources || []) {
        const fresh = byId.get(resource.id) as any
        if (!fresh?.extraProps) continue
        const target = resource as any
        if (!target.extraProps) target.extraProps = {}
        for (const def of defs) {
          const prop = metadataPropName(def.key)
          if (fresh.extraProps[prop] !== undefined) target.extraProps[prop] = fresh.extraProps[prop]
        }
      }
    } catch (e) {
      console.warn('[folderviews] metadata columns: cannot load values', e)
    }
  }

  watch(
    [columnDefs, () => unref(currentFolder)?.id],
    ([defs]) => {
      const folder = unref(currentFolder)
      const sp = unref(space)
      if (!defs.length || !folder || !sp) return
      let newlyRegistered = false
      for (const def of defs) {
        if (registeredKeys.has(def.key)) continue
        clientService.webdav.registerExtraProp(metadataPropName(def.key))
        registeredKeys.add(def.key)
        newlyRegistered = true
      }
      const loadKey = `${folder.id}|${defs.map((d) => d.key).join(',')}`
      if (newlyRegistered && unref(loadedFor) !== loadKey) {
        loadedFor.value = loadKey
        loadMissingValues(folder, sp, defs)
      }
    },
    { immediate: true }
  )

  const columnExtension = {
    id: 'com.kosmos-eu.folderviews.resource-table-column.metadata',
    type: 'resourceTableColumn',
    extensionPointIds: ['global.files.resource-table-column'],
    getColumns() {
      return unref(columnDefs).map((def) => ({
        name: metadataColumnName(def.key),
        title: def.label || def.key,
        sortable: true,
        getValue: (resource: Resource) =>
          formatMetadataValue((resource as any).extraProps?.[metadataPropName(def.key)], def)
      }))
    }
  }

  const sortExtension = {
    id: 'com.kosmos-eu.folderviews.sort-field-modifier.metadata-columns',
    type: 'sortFieldModifier',
    extensionPointIds: ['global.files.sort-field-modifier'],
    modifySortFields(fields: any[]) {
      const defs = unref(columnDefs)
      if (!defs.length) return fields
      return [
        ...fields,
        ...defs.map((def) => ({
          name: metadataColumnName(def.key),
          label: def.label || def.key,
          // path as array: the property name contains dots
          prop: ['extraProps', metadataPropName(def.key)],
          sortable: true
        }))
      ]
    }
  }

  return { columnDefs, extensions: [columnExtension, sortExtension] }
}
