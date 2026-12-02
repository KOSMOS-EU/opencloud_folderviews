import { defineWebApplication, useClientService, useSideBar, useResourcesStore, useSpacesStore, useRouter, useExtensionRegistry, useAuthStore, useAppsStore, createFileRouteOptions, createLocationSpaces, AppWrapperRoute, useModals, useMessages } from '@opencloud-eu/web-pkg'
import { directStartHref, isAppRouteName } from './appRouteName'
import { useGettext } from 'vue3-gettext'
import { computed, markRaw, ref, watch, nextTick } from 'vue'
import { WebDAV } from '@opencloud-eu/web-client/webdav'
// Browser-safe path helpers (Node's path module may not be available)
function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i <= 0 ? '/' : p.substring(0, i)
}
import ViewTypeEditor from './components/ViewTypeEditor.vue'
import FolderSettingsPanel from './components/FolderSettingsPanel.vue'
import PreviewPanel from './components/PreviewPanel.vue'
import { isPreviewSupported } from './composables/usePreviewSupport'
import { getPreferenceDefinitions, useFolderviewSettings, registerAktzSortToggle } from './composables/useFolderviewSettings'
import { prefixResources, getFileReference } from './composables/useFileReference'
import { useMetadataColumns } from './composables/useMetadataColumns'
import { getNextLevelInfo, findNextAvailableNumber, extractChildNumber, formatAzNumber } from './composables/azFormat'
import RenameAzModal from './components/RenameAzModal.vue'
import CreateFolderAzModal from './components/CreateFolderAzModal.vue'
import AktenplanView from './views/AktenplanView.vue'
import AkteView from './views/AkteView.vue'
import VorgangView from './views/VorgangView.vue'
import RegisterView from './views/RegisterView.vue'
import ResourceTree from './components/ResourceTree.vue'
import ResourceMetro from './components/ResourceMetro.vue'
import ResourceElements from './components/ResourceElements.vue'
import ResourceTagList from './components/ResourceTagList.vue'
import TypedFolderToolbar from './components/TypedFolderToolbar.vue'
import LearnEditor from './components/LearnEditor.vue'
import AppModeBar from './components/AppModeBar.vue'
import { useAppModeStore } from './composables/useAppModeStore'
import { useAppMenuStore } from './composables/useAppMenuStore'
import translations from '../l10n/translations.json'

const applicationId = 'folderviews'

export default defineWebApplication({
  setup() {
    const { $gettext } = useGettext()

    const routes = [
      {
        name: 'viewtype-editor',
        path: '/:driveAliasAndItem(.*)?',
        component: AppWrapperRoute(ViewTypeEditor, { applicationId }),
        meta: {
          authContext: 'hybrid',
          patchCleanPath: true
        }
      }
    ]

    const appInfo = {
      name: $gettext('Folder Views'),
      id: applicationId,
      icon: 'archive',
      color: '#5c6bc0',
      defaultExtension: 'viewtype',
      extensions: [
        {
          extension: 'viewtype',
          routeName: 'viewtype-editor',
          label: $gettext('Edit type schema'),
          icon: 'settings-3',
          newFileMenu: false
        }
      ]
    }

    // Typed FolderView handlers keyed by _type_ name
    const folderViewHandlers = {
      aktenplan: markRaw(AktenplanView),
      akte: markRaw(AkteView),
      vorgang: markRaw(VorgangView),
      register: markRaw(RegisterView)
    }

    // User preferences (checkboxes on /account/extensions)
    const prefDefs = getPreferenceDefinitions()
    const { showAktzInName, userAppCompact, userAppNewWindow, ignoreAktzSort } = useFolderviewSettings()
    registerAktzSortToggle(ignoreAktzSort, showAktzInName)

    // App im eigenen Fenster UND kompakt: Marke am <html>, damit Themes dort ihren Rand weglassen können
    // (Nutzer 2026-11-17: Rand nur in diesem Fall weg, nicht pauschal im Kompaktmodus).
    const startQuery = new URLSearchParams(window.location.search)
    if (startQuery.get('appCompact') === 'true' && startQuery.get('appNewWindow') === 'true') {
      document.documentElement.dataset.appWindow = 'compact'
    }

    function downloadUrlFile(fileName: string, url: string) {
      const isLinux = /Linux/.test(navigator.userAgent)
      const isMac = /Mac/.test(navigator.userAgent)

      let content: string
      let ext: string
      let mime: string

      if (isLinux) {
        content = `[Desktop Entry]\nType=Link\nName=${fileName}\nURL=${url}\nIcon=text-x-generic\n`
        ext = 'desktop'
        mime = 'application/x-desktop'
      } else if (isMac) {
        content = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>${url}</string></dict></plist>`
        ext = 'webloc'
        mime = 'application/xml'
      } else {
        content = `[InternetShortcut]\r\nURL=${url}\r\n`
        ext = 'url'
        mime = 'application/internet-shortcut'
      }

      const blob = new Blob([content], { type: mime })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${fileName}.${ext}`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(a.href)
    }

    // Extensions: folder views + aktenzeichen preference toggle
    const metadataColumns = useMetadataColumns()

    const extensions = computed(() => [
      {
        id: 'com.kosmos-eu.folderviews.folder-view.resource-tree',
        type: 'folderView',
        extensionPointIds: [
          'app.files.folder-views.folder',
          'app.files.folder-views.project-spaces'
        ],
        folderView: {
          name: 'resource-tree',
          label: $gettext('Tree view'),
          icon: { name: 'node-tree', fillType: 'none' },
          component: markRaw(ResourceTree)
        }
      },
      {
        id: 'com.kosmos-eu.folderviews.folder-view.resource-metro',
        type: 'folderView',
        extensionPointIds: [
          'app.files.folder-views.folder',
          'app.files.folder-views.project-spaces'
        ],
        folderView: {
          name: 'resource-metro',
          label: $gettext('Metro view'),
          icon: { name: 'dashboard', fillType: 'fill' },
          component: markRaw(ResourceMetro)
        }
      },
      {
        id: 'com.kosmos-eu.folderviews.folder-view.resource-elements',
        type: 'folderView',
        extensionPointIds: [
          'app.files.folder-views.folder',
          'app.files.folder-views.project-spaces'
        ],
        folderView: {
          name: 'resource-elements',
          label: $gettext('Element view'),
          icon: { name: 'layout-4', fillType: 'line' },
          component: markRaw(ResourceElements)
        }
      },
      {
        id: 'com.kosmos-eu.folderviews.folder-view.resource-tag-list',
        type: 'folderView',
        extensionPointIds: [
          'app.files.folder-views.folder',
          'app.files.folder-views.project-spaces'
        ],
        folderView: {
          name: 'resource-tag-list',
          label: $gettext('Tag search'),
          icon: { name: 'price-tag-3', fillType: 'line' },
          component: markRaw(ResourceTagList)
        }
      },
      ...prefDefs.extensions,
      // Folder Settings sidebar panel
      {
        id: 'com.kosmos-eu.folderviews.sidebar-panel.folder-settings',
        type: 'sidebarPanel',
        extensionPointIds: ['global.files.sidebar'],
        panel: {
          name: 'folder-settings',
          icon: 'settings-3',
          title: () => $gettext('Folder settings'),
          component: markRaw(FolderSettingsPanel),
          componentAttrs: (context: any) => ({
            space: context?.root,
            resource: context?.items?.[0]
          }),
          isRoot: () => false,
          isVisible: (context: any) => {
            if (context?.items?.length !== 1) return false
            return context.items[0]?.type === 'folder'
          }
        }
      },
      // Preview sidebar sub-panel (txt, md, pdf, images)
      {
        id: 'com.kosmos-eu.folderviews.sidebar-panel.preview',
        type: 'sidebarPanel',
        extensionPointIds: ['global.files.sidebar'],
        panel: {
          name: 'preview',
          icon: 'eye',
          title: () => $gettext('Preview'),
          component: markRaw(PreviewPanel),
          componentAttrs: (context: any) => ({
            space: context?.root,
            resource: context?.items?.[0]
          }),
          isRoot: () => false,
          isVisible: (context: any) => {
            const item = context?.items?.[0]
            if (context?.items?.length !== 1) return false
            if (item?.type !== 'file') return false
            return isPreviewSupported(item?.name)
          }
        }
      },
      // Context menu action to open the preview panel
      {
        id: 'com.kosmos-eu.folderviews.action.preview',
        type: 'action',
        extensionPointIds: ['global.files.context-actions'],
        action: {
          name: 'preview',
          icon: 'eye',
          label: () => $gettext('Preview'),
          category: 'secondary',
          handler: () => {
            const sidebarStore = useSideBar()
            sidebarStore.openSideBarPanel('preview')
          },
          isVisible: (options: any) => {
            const resource = options?.resources?.[0]
            if (!resource || options?.resources?.length !== 1) return false
            if (resource.type !== 'file') return false
            return isPreviewSupported(resource?.name)
          }
        }
      },
      // App mode bar: renders when ?appMode=true, hides sidebar/search
      // App mode: primary nav in topbar center (replaces search bar)
      {
        id: 'com.kosmos-eu.folderviews.app-mode-primary-nav',
        type: 'customComponent',
        extensionPointIds: ['app.runtime.appMode.primaryNav'],
        content: markRaw(AppModeBar)
      },
      // Space header: TypedFolderToolbar renders its own header when folder is typed,
      // otherwise passes through to SpaceHeader for normal folders
      {
        id: 'com.kosmos-eu.folderviews.space-header',
        type: 'customComponent',
        extensionPointIds: ['app.files.generic-space-header'],
        content: markRaw(TypedFolderToolbar)
      },
      // Context menu action to open the sidebar panel
      {
        id: 'com.kosmos-eu.folderviews.action.folder-settings',
        type: 'action',
        extensionPointIds: ['global.files.context-actions'],
        action: {
          name: 'folder-settings',
          icon: 'settings-3',
          label: () => $gettext('Folder settings'),
          category: 'secondary',
          handler: () => {
            const sidebarStore = useSideBar()
            sidebarStore.openSideBarPanel('folder-settings')
          },
          isVisible: (options: any) => {
            const resource = options?.resources?.[0]
            if (!resource) return false
            if (resource.type !== 'folder' && resource.type !== 'space') return false
            if (options?.resources?.length !== 1) return false
            return true
          }
        }
      },
      // Leaf apps: register at app.folderviews.leaf-apps extension point
      // External extensions (e.g. mdm-editor) register the same way
      {
        id: 'com.kosmos-eu.folderviews.leaf-app.learn-editor',
        type: 'customComponent',
        extensionPointIds: ['app.folderviews.leaf-apps'],
        content: markRaw(LearnEditor),
        appName: 'learn-editor',
        appIcon: 'book-open'
      },
      {
        id: 'com.kosmos-eu.folderviews.leaf-app.viewtype-editor',
        type: 'customComponent',
        extensionPointIds: ['app.folderviews.leaf-apps'],
        content: markRaw(ViewTypeEditor),
        appName: 'viewtype-editor',
        appIcon: 'settings-3'
      },
      // Context menu action: navigate to .views/ folder (Ordnertypen)
      {
        id: 'com.kosmos-eu.folderviews.action.folder-types',
        type: 'action',
        extensionPointIds: ['global.files.context-actions'],
        action: {
          name: 'folder-types',
          icon: 'layout-grid',
          label: () => $gettext('Folder types'),
          category: 'secondary',
          handler: (options: any) => {
            const resource = options?.resources?.[0]
            // If the resource is a space itself, use it as the space; otherwise use options.space
            const space = resource?.type === 'space' ? resource : options?.space
            if (!space) return
            const { params, query } = createFileRouteOptions(space, { path: '.views' })
            router.push(createLocationSpaces('files-spaces-generic', {
              params,
              query: { ...query, 'view-mode': 'resource-metro' }
            }))
          },
          isVisible: (options: any) => {
            if (!options?.resources?.length) return false
            const r = options.resources[0]
            return r.type === 'space' && options.resources.length === 1
          }
        }
      },
      // Pin: download a .url shortcut file pointing to the document in compact app mode
      {
        id: 'com.kosmos-eu.folderviews.action.pin-to-desktop',
        type: 'action',
        extensionPointIds: ['global.files.context-actions'],
        action: {
          name: 'pin-to-desktop',
          icon: 'pushpin',
          label: () => 'Pin',
          category: 'secondary',
          handler: (options: any) => {
            try {
              const resource = options?.resources?.[0]
              const space = options?.space
              if (!resource || !space) return

              const driveAliasAndItem = space.getDriveAliasAndItem(resource)
              const fileId = resource.fileId
              if (!driveAliasAndItem || !fileId) return

              // Find the editor route for this file extension
              const appsStore = useAppsStore()
              const ext = resource.extension?.toLowerCase()
              const match = appsStore.fileExtensions.find(
                (fe: any) => fe.extension?.toLowerCase() === ext && fe.hasPriority
              ) || appsStore.fileExtensions.find(
                (fe: any) => fe.extension?.toLowerCase() === ext
              )
              const routeName = match?.routeName || match?.app
              if (!routeName) return

              const href = router.resolve({
                name: routeName,
                params: { driveAliasAndItem },
                query: { fileId, appCompact: 'true' }
              }).href

              downloadUrlFile(resource.name, window.location.origin + href)
            } catch (e) {
              console.error('[Pin] error:', e)
            }
          },
          isVisible: (options: any) => {
            if (!options?.resources?.length || options.resources.length !== 1) return false
            const r = options.resources[0]
            return r.type === 'file'
          }
        }
      },
      // Rename handler: AZ-aware rename when prefix mode is active
      // Hooks into global.files.rename-handler extension point
      {
        id: 'com.kosmos-eu.folderviews.rename-handler',
        type: 'renameHandler',
        extensionPointIds: ['global.files.rename-handler'],
        handler: async ({ space, resource, renameResource }: any) => {
          if (!showAktzInName.value) return false

          const parentAzRaw = (resource as any).extraProps?.['om:parent-oy.fileReference']
          const parentAz = parentAzRaw ? String(parentAzRaw) : ''
          const fullAz = String(getFileReference(resource) || '')

          // AZ-Modal only if parent has an AZ (provides the prefix)
          if (!parentAz) return false
          const originalName = (resource as any)._originalName || resource.name || ''

          // Compute level info and siblings for validation
          const levelInfo = getNextLevelInfo(parentAz)
          const azSeparator = levelInfo?.separator ?? ''
          const azPadWidth = levelInfo?.padWidth ?? 0

          // Extract current number from full AZ
          const currentNum = extractChildNumber(fullAz, parentAz)
          const azInitialNumber = currentNum !== null ? String(currentNum) : ''

          // List siblings for duplicate checking
          let siblingRefs: string[] = []
          try {
            const parentPath = resource.path ? resource.path.replace(/\/[^/]+$/, '') || '/' : '/'
            const { children } = await clientService.webdav.listFiles(space, { path: parentPath })
            siblingRefs = children
              .filter((c: any) => c.type === 'folder' && c.id !== resource.id)
              .map((c: any) => getFileReference(c))
              .filter(Boolean)
          } catch { /* ignore */ }

          const { dispatchModal } = useModals()
          const { showErrorMessage } = useMessages()

          const onRename = async (newFileName: string, newFileReference: string) => {
            try {
              if (newFileName !== originalName) {
                await renameResource(space, resource, newFileName)
              }
              if (newFileReference !== fullAz) {
                const httpClient = (clientService as any).httpAuthenticated
                if (httpClient) {
                  const itemId = `${space.id}!${resource.id.split('!').pop()}`
                  await httpClient.put(
                    `/graph/v1beta1/drives/${space.id}/items/${itemId}/metadata`,
                    { 'oy.fileReference': newFileReference }
                  )
                }
              }
              const { eventBus } = await import('@opencloud-eu/web-pkg')
              eventBus.publish('app.files.list.load')
            } catch (error: any) {
              console.error(error)
              showErrorMessage({
                title: $gettext('Failed to rename "%{file}"', { file: originalName }),
                errors: [error]
              })
            }
          }

          dispatchModal({
            title: $gettext('Rename'),
            confirmText: $gettext('Rename'),
            customComponent: markRaw(RenameAzModal) as any,
            customComponentAttrs: () => ({
              resource,
              parentAz,
              azSeparator,
              azPadWidth,
              azInitialNumber,
              azSiblingRefs: siblingRefs,
              initialFullAz: fullAz,
              initialName: originalName,
              onRename
            })
          })
          return true  // handled
        }
      },
      // Create folder handler: AZ-aware create folder when prefix mode is active
      // Hooks into global.files.create-folder-handler extension point
      {
        id: 'com.kosmos-eu.folderviews.create-folder-handler',
        type: 'createFolderHandler',
        extensionPointIds: ['global.files.create-folder-handler'],
        handler: async ({ space, currentFolder, addNewFolder }: any) => {
          if (!showAktzInName.value) return false

          const parentAzRaw = (currentFolder as any)?.extraProps?.['om:oy.fileReference']
          const parentAz = parentAzRaw ? String(parentAzRaw) : ''
          if (!parentAz) return false

          // Compute level info and siblings
          const levelInfo = getNextLevelInfo(parentAz)
          const azSeparator = levelInfo?.separator ?? ''
          const azPadWidth = levelInfo?.padWidth ?? 0

          let siblingRefs: string[] = []
          try {
            const { children } = await clientService.webdav.listFiles(space, { path: currentFolder.path })
            siblingRefs = children
              .filter((c: any) => c.type === 'folder')
              .map((c: any) => getFileReference(c))
              .filter(Boolean)
          } catch { /* ignore */ }

          const nextNum = findNextAvailableNumber(siblingRefs, parentAz)

          const { dispatchModal } = useModals()
          const { showErrorMessage } = useMessages()

          const onCreate = async (folderName: string, fileReference: string) => {
            try {
              await addNewFolder(folderName)
              if (fileReference) {
                const httpClient = (clientService as any).httpAuthenticated
                if (httpClient) {
                  const { children } = await clientService.webdav.listFiles(space, { path: currentFolder.path })
                  const newFolder = children.find((r: any) => r.name === folderName)
                  if (newFolder) {
                    const itemId = `${space.id}!${newFolder.id.split('!').pop()}`
                    await httpClient.put(
                      `/graph/v1beta1/drives/${space.id}/items/${itemId}/metadata`,
                      { 'oy.fileReference': fileReference }
                    )
                  }
                }
              }
              const { eventBus } = await import('@opencloud-eu/web-pkg')
              eventBus.publish('app.files.list.load')
            } catch (error: any) {
              console.error(error)
              showErrorMessage({
                title: $gettext('Failed to create folder'),
                errors: [error]
              })
            }
          }

          dispatchModal({
            title: $gettext('New Folder'),
            confirmText: $gettext('Create'),
            customComponent: markRaw(CreateFolderAzModal) as any,
            customComponentAttrs: () => ({
              parentAz,
              azSeparator,
              azPadWidth,
              azInitialNumber: String(nextNum),
              azSiblingRefs: siblingRefs,
              initialName: '',
              onCreate
            })
          })
          return true
        }
      },
      // Resource transformer: prefix resource names with Aktenzeichen (if user pref enabled)
      {
        id: 'com.kosmos-eu.folderviews.resource-transformer.aktenzeichen',
        type: 'resourceTransformer',
        extensionPointIds: ['global.files.resource-transformer'],
        transformResources(resources: any[]) {
          if (!showAktzInName.value) return resources
          return prefixResources(resources)
        }
      },
      // Sort field modifier: sort by original name when AZ sort toggle is active
      {
        id: 'com.kosmos-eu.folderviews.sort-field-modifier.aktenzeichen',
        type: 'sortFieldModifier',
        extensionPointIds: ['global.files.sort-field-modifier'],
        modifySortFields(fields: any[]) {
          if (!showAktzInName.value || !ignoreAktzSort.value) return fields
          return fields.map((f: any) =>
            f.name === 'name' ? { ...f, prop: '_originalName' } : f
          )
        }
      },
      // Metadata columns of the files table from the folder type schema (.views/<type>.viewtype, "columns")
      ...(metadataColumns.extensions as any[])
    ])

    // Extension points
    const leafAppExtensionPoint = {
      id: 'app.folderviews.leaf-apps',
      extensionType: 'customComponent' as const,
      multiple: true
    }

    const extensionPoints = computed(() => [
      ...prefDefs.extensionPoints,
      leafAppExtensionPoint
    ])

    const router = useRouter()
    const appModeStore = useAppModeStore()
    const appMenuStore = useAppMenuStore()

    // App Mode: preserve query params within app space, disable when leaving
    router.beforeEach((to, from) => {
      if (!appModeStore.isEnabled) return
      // Leaving the app space → disable app mode, strip app-mode query params
      if (appModeStore.spaceAlias && !to.path.includes(appModeStore.spaceAlias)) {
        appModeStore.disable()
        const clean = { ...to.query }
        delete clean['appMode']
        delete clean['view-mode']
        delete clean['tiles-size']
        return { ...to, query: clean }
      }
      // Within app space → preserve query params
      const needed = ['appMode', 'view-mode', 'tiles-size']
      const missing = needed.filter(k => from.query[k] && !to.query[k])
      if (missing.length > 0) {
        const merged = { ...to.query }
        for (const k of missing) merged[k] = from.query[k] as string
        return { ...to, query: merged }
      }
    })

    // App Compact + New Window: intercept navigation to external-* app routes.
    // Craft-Apps (opencraft: Routen wordcraft, pdfcraft, …) sind Editoren ohne das Wort im Namen.
    router.beforeEach((to, from) => {
      const routeName = String(to.name || '')
      if (!routeName.startsWith('external-') && !isAppRouteName(routeName)) return
      // Already opened in compact/new window — don't intercept again
      if (to.query.appCompact || to.query.appNewWindow) return

      if (!userAppCompact.value && !userAppNewWindow.value) return

      const query = { ...to.query }
      if (userAppCompact.value) query.appCompact = 'true'

      if (userAppNewWindow.value) {
        query.appNewWindow = 'true'
        const resolved = router.resolve({ ...to, query })
        window.open(directStartHref(resolved) || resolved.href, '_blank', 'menubar=no,toolbar=no,location=no,status=no')
        return { path: from.path, query: from.query }
      }

      return { ...to, query }
    })

    // Register oy.* metadata as extra DAV properties via om: namespace
    // (come in PROPFIND/search, no extra API calls — reva resolves from xattrs)
    const clientService = useClientService()
    clientService.webdav.registerExtraProp('om:oy.fileReference')
    clientService.webdav.registerExtraProp('om:oy.color')
    clientService.webdav.registerExtraProp('om:oy.note')
    clientService.webdav.registerExtraProp('om:oy.app')
    clientService.webdav.registerExtraProp('om:oy.ftype')
    clientService.webdav.registerExtraProp('om:parent-oy.fileReference')

    // Space Apps: load from server and register as appMenuItem extensions
    interface SpaceApp {
      spaceId: string
      spaceName: string
      driveAlias?: string
      driveType?: string
      name: string
      icon?: string
      color?: string
      defaultView?: string
      defaultPath?: string
      menu?: any[]
    }

    const spaceApps = ref<SpaceApp[]>([])

    // Load space apps after authentication
    const authStore = useAuthStore()
    const loadSpaceApps = () => {
      const httpClient = (clientService as any).httpAuthenticated
      if (!httpClient) return
      httpClient.get('/graph/v1beta1/extensions/apps')
        .then((res: any) => {
          const apps = res?.data?.apps || []
          if (apps.length > 0) {
            spaceApps.value = apps;
            (window as any).__spaceApps = apps
          }
        })
        .catch(() => { /* server may not support apps endpoint */ })
    }
    watch(() => authStore.userContextReady, (ready) => {
      if (ready) loadSpaceApps()
    }, { immediate: true })

    const spaceAppExtensions = computed(() =>
      spaceApps.value.map(app => ({
        id: `com.kosmos-eu.folderviews.space-app.${app.spaceId}`,
        type: 'appMenuItem' as const,
        label: () => app.name,
        icon: app.icon || 'grid',
        color: app.color,
        handler: () => {
          appModeStore.disable()
          const alias = app.driveAlias || `project/${app.spaceName.toLowerCase().replace(/\s+/g, '-')}`
          const subPath = app.defaultPath || ''
          const query: Record<string, string> = {}
          if (app.defaultView) query['view-mode'] = app.defaultView
          if (app.menu?.length) {
            appModeStore.enable(app, alias)
            query['appMode'] = 'true'
            if (!query['view-mode']) query['view-mode'] = 'resource-metro'
          }
          router.push({
            path: `/files/spaces/${alias}${subPath}`,
            query
          })
        }
      }))
    )

    // Navigate to space with view-mode: two-step push (reset) + replace (set view)
    // Single push doesn't work because useRouteQuery setters restore old params
    const navigateWithView = (path: string, viewMode: string) => {
      appModeStore.disable()
      router.push({ path, query: {} }).catch(() => {}).finally(() => {
        setTimeout(() => router.replace({ path, query: { 'view-mode': viewMode } }), 50)
      })
    }

    const filesMenuItem = {
      id: 'com.kosmos-eu.folderviews.files-menu-item',
      type: 'appMenuItem' as const,
      label: () => $gettext('Files'),
      icon: 'folder-6',
      color: 'var(--oc-role-secondary)',
      priority: 10,
      handler: () => {
        const spacesStore = useSpacesStore()
        const personal = spacesStore.personalSpace
        const alias = personal?.driveAlias || 'personal/home'
        navigateWithView(`/files/spaces/${alias}`, 'resource-table')
      }
    }

    const intranetMenuItem = {
      id: 'com.kosmos-eu.folderviews.intranet-menu-item',
      type: 'appMenuItem' as const,
      label: () => 'Intranet',
      icon: 'global',
      color: '#1565C0',
      priority: 20,
      handler: () => navigateWithView('/files/spaces/project/intranet', 'resource-elements')
    }

    const mdmMenuItem = {
      id: 'com.kosmos-eu.folderviews.mdm-menu-item',
      type: 'appMenuItem' as const,
      label: () => 'MDM',
      icon: 'smartphone',
      color: '#2E7D32',
      priority: 30,
      handler: () => navigateWithView('/files/spaces/project/mdm', 'resource-metro')
    }

    // Build appMenuItems from registered entries (via useAppMenuStore)
    const registeredMenuItems = computed(() =>
      appMenuStore.items.map(entry => ({
        id: `com.kosmos-eu.folderviews.registered.${entry.spaceAlias}`,
        type: 'appMenuItem' as const,
        label: () => entry.label,
        icon: entry.icon,
        color: entry.color,
        priority: entry.priority || 50,
        handler: () => {
          if (entry.appMode) {
            appModeStore.enable({
              spaceId: '',
              spaceName: entry.label,
              driveAlias: entry.spaceAlias,
              driveType: 'project',
              name: entry.label,
              icon: entry.icon,
              color: entry.color
            }, entry.spaceAlias)
          }
          if (entry.routeName) {
            router.push({
              name: entry.routeName,
              params: { driveAliasAndItem: entry.spaceAlias },
              query: entry.appMode ? { appMode: 'true' } : {}
            })
          } else {
            const query: Record<string, string> = {}
            if (entry.appMode) query['appMode'] = 'true'
            if (entry.defaultView) query['view-mode'] = entry.defaultView
            router.push({ path: `/files/spaces/${entry.spaceAlias}`, query })
          }
        }
      }))
    )

    const allExtensions = computed(() => {
      const spacesStore = useSpacesStore()
      const hasMdmSpace = spacesStore.spaces.some(
        (s: any) => s.name?.toLowerCase() === 'mdm'
      )
      return [
        ...extensions.value,
        ...spaceAppExtensions.value,
        ...registeredMenuItems.value,
        filesMenuItem,
        intranetMenuItem,
        ...(hasMdmSpace ? [mdmMenuItem] : [])
      ]
    })

    return {
      appInfo,
      routes,
      translations,
      extensions: allExtensions,
      extensionPoints,
      folderViewHandlers
    }
  }
})
