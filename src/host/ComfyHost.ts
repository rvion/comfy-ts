import { getComfyStorage } from 'src/storage/ComfyStorage.ts'
import { type } from 'arktype'
import type { KnownComfyPluginTitle } from 'src/manager/generated/KnownComfyPluginTitle.ts'
import type { KnownComfyPluginURL } from 'src/manager/generated/KnownComfyPluginURL.ts'
import type { ComfyManagerPluginInfo } from 'src/manager/types/ComfyManagerPluginInfo.ts'
import type { ComfyExecution } from 'src/runner/ComfyExecution.ts'
import type { ComfyApiJson } from 'src/sdk-generator/comfy-api-json.ts'
import { parseWorkflowJson } from 'src/litegraph/normalizeWorkflow.ts'
import { type PreviewMethod, previewMethodFromSystemStats } from 'src/host/previewMethod.ts'
import {
   binaryFrameType,
   isPreviewFrameType,
   type ParsedPreviewFrame,
   parseBinaryWsFrame,
   parsePreviewFrame,
} from 'src/runner/wsBinaryFrame.ts'
import { convertLiteGraphToPrompt } from 'src/sdk-generator/litegraphToApiRequestPayload.ts'
import { asComfyWorkflowID, ComfyWorkflow } from 'src/runner/ComfyWorkflow.ts'
import {
   type ComfyStatusData,
   type LogEntry,
   type PromptID,
   type PendingWsItem,
   type PromptRelated_WsMsg,
   type WsMsg,
   WsMsg_ark,
   isIgnoredWsEventType,
   isRoutedWsEventType,
   WsMsgLogsData_ark,
} from 'src/runner/ComfyWsApi.ts'
import { ComfySchema } from 'src/sdk-generator/ComfySchema.ts'
import { type ComfySchemaJSON, ComfySchemaJSON_ark } from 'src/sdk-generator/ComfyUIObjectInfoTypes.ts'
import type { EmbeddingName } from 'src/sdk-generator/comfyui-types.ts'
import { type AbsolutePath, type Maybe, type number_Timestamp, type Tagged } from 'src/types/index.ts'
import { exhaust } from 'src/utils/exhaust.ts'
import { extractErrorMessage } from 'src/utils/extractErrorMessage.ts'
import { printArkResultInConsole } from 'src/utils/printArkResultInConsole.ts'
import { readableStringify } from 'src/utils/stringifyReadable.ts'
import { logError as toastError, logInfo } from 'src/utils/log.ts'
import type { ComfyInstallType } from 'src/host/ComfyInstallType.ts'
import { ComfyManager } from 'src/host/ComfyManager.ts'
import { ComfyUploader } from 'src/host/ComfyUploader.ts'
import { namesNoAddress, readHostFile } from 'src/host/hostFile.ts'
import { type ParsedHostBase, parseHostBase, renderHttpBase, renderWsUrl } from 'src/host/hostUrl.ts'
import type { Requirements } from 'src/host/Requirements.ts'
import { ResilientWebSocketClient, type WsMessageEvent } from 'src/host/ResilientWebsocket.ts'
import { DefinedWorkflow, type DefineWorkflowSpec } from 'src/vars/DefinedWorkflow.ts'
import type { VarsSpec } from 'src/vars/ComfyVars.ts'
import { diffSchemas, MODEL_LISTS, type SchemaDrift } from 'src/host/schemaDrift.ts'
import type { ComfyOrgApiKeySource } from 'src/runner/comfyOrgApiKey.ts'

export type ComfyHostID = Tagged<string, { HostID: true }>
export type ComfyHostData = {
   id: string

   /** full base url as pasted from a provider (https://cloud.comfy.org,
    * https://xxx.modal.run, http://192.168.0.20:8188/comfy).
    * Exactly ONE of url OR the legacy host+port (+https?) spelling. */
   url?: string
   host?: string
   port?: number
   https?: boolean

   /** sent as X-API-Key on every request AND the ws upgrade.
    * NEVER persist the value: read it from an env var (e.g. COMFY_CLOUD_API_KEY) */
   apiKey?: string
   /** the Comfy account key (platform.comfy.org) that paid partner API nodes bill to, sent as
    * `extra_data.api_key_comfy_org` with a prompt that holds one. A thunk is read only when such
    * a run starts. `RunSettings.comfyOrgApiKey` overrides it for one run; a cloud.comfy.org host
    * falls back to its apiKey. NEVER persist the value (architecture.md, Partner API nodes) */
   comfyOrgApiKey?: ComfyOrgApiKeySource
   /** default true. false = never write sdk.d.ts to .comfy-ts/hosts/<id>/ —
    * schema updates stay in-memory. The comfy-cloud example sets false: its sdk
    * home is the COMMITTED examples/comfy-cloud/sdk.d.ts (gen:sdk:cloud), and a
    * second copy under .comfy-ts/hosts/ would double-declare the globals. */
   sdkAutoWrite?: boolean
   /** extra headers merged into every request + the ws upgrade (Modal-style auth pairs) */
   headers?: Record<string, string>

   // for extra features using path manipulation
   installType?: ComfyInstallType

   // misc
   onWsMessageAny?: (e: WsMessageEvent) => void
   onWsMessageArrayBuffer?: (e: ArrayBuffer) => void
   onWsMessageJSON?: (e: WsMsg) => void
}

export type ConnectOptions = {
   /** 'auto' (default): reuse cache when fresh · 'refresh': always fetch · 'cache': never fetch */
   schema?: 'auto' | 'refresh' | 'cache'
   /** max cache age for 'auto' (default 24h) */
   maxAgeMs?: number
   /**
    * deadline for the FIRST connect, default 30s. 0 or Infinity waits forever.
    * A refused TCP connection is a ws CLOSE, not a dead transport, so without a
    * deadline `connect()` sat in the 2s reconnect loop and never settled: scripts
    * hung with no error and `comfy-ts serve` wedged the module behind its mutex.
    * Reconnects AFTER a successful connect are untouched and still retry forever.
    */
   timeoutMs?: number
}

/** the host answered a run check route, but not as ComfyUI does (no such route, another shape) */
export class HostRouteUnusableError extends Error {
   /** name, not instanceof: the cli bundle and dist/index.js each define this class */
   override readonly name = 'HostRouteUnusableError'
}

/** the host never came up within ConnectOptions.timeoutMs */
export class ComfyHostUnreachableError extends Error {
   /** name, not instanceof: the cli bundle and dist/index.js each define this class */
   override readonly name = 'ComfyHostUnreachableError'
}

const DEFAULT_CONNECT_TIMEOUT_MS = 30_000

// biome-ignore format: misc
type SchemaUpdateResult = Maybe<{ type: 'success' } | { type: 'error'; error: unknown }>

type ServerLog = {
   at: string
   content: string
   id: number
}

/** auth failure with a SPECIFIC meaning (per the Comfy Cloud error table):
 * 401 invalid/missing key · 402 insufficient credits · 429 subscription inactive
 * (or plain rate limiting on non-cloud hosts). The key value never appears here. */
export class ComfyHostAuthError extends Error {
   constructor(
      public code: 401 | 402 | 429,
      public hostId: string,
      message: string,
   ) {
      super(message)
      this.name = 'ComfyHostAuthError'
   }
}

type LatentPreview = { promptID: Maybe<PromptID>; receivedAt: number_Timestamp; blob: Blob; url: string }

export class ComfyHost<ID extends string = string> {
   // ----- misc paths where we'll store host-related files -----
   cacheFolder: AbsolutePath

   comfyJSONPath: AbsolutePath
   embeddingsPath: AbsolutePath
   sdkDTSPath: AbsolutePath

   /** the schema instance with all methods to interract with the host schema */
   schema: ComfySchema
   uploader = new ComfyUploader(this)

   /** parsed ONCE from data (url-first, legacy host/port/https, or the address `gen` saved for
    * the id alone): the url ground truth. Throws the noAddress text when there is none */
   get base(): ParsedHostBase {
      this.readSavedAddress()
      if (this._base == null) throw new Error(this.noAddress ?? `host '${this.data.id}': no address`)
      return this._base
   }
   private _base: ParsedHostBase | null = null

   /** why the id alone found no saved address; null when the host has one. An import stays safe
    * (like a missing schema cache): the error is logged once, then thrown at first use */
   noAddress: string | null = null

   /** `host:port` for labels, or a short note when there is no address; never throws */
   get addressLabel(): string {
      return this._base == null ? 'no saved address' : `${this._base.host}:${this._base.port}`
   }

   /** read again at each use until found: a `comfy-ts gen` run after the import (a TUI or a
    * serve that stays up) makes the host usable without a restart */
   private readSavedAddress(): void {
      if (this._base != null || !namesNoAddress(this.data)) return
      const saved = readHostFile(getComfyStorage(), this.cacheFolder, this.data.id)
      this._base = saved.base
      this.noAddress = saved.error
   }

   constructor(public data: ComfyHostData & { id: ID }) {
      /** folder where file related to the host config will be cached */
      this.cacheFolder = comfyts.resolveFromHosts(this.data.id)
      const storage = getComfyStorage()

      if (namesNoAddress(this.data)) {
         this.readSavedAddress()
         if (this.noAddress != null) toastError(this.noAddress)
      } else this._base = parseHostBase(this.data)

      // create the folder if it does not exist
      if (!storage.exists(this.cacheFolder)) {
         console.log('🟢 creating folder', this.cacheFolder)
         storage.mkdirp(this.cacheFolder)
      }

      this.comfyJSONPath = comfyts.resolve(this.cacheFolder, `object_info.json`)
      this.embeddingsPath = comfyts.resolve(this.cacheFolder, `embeddings.json`)
      this.sdkDTSPath = comfyts.resolve(this.cacheFolder, `sdk.d.ts`)

      /** create a new schema */
      this.schema = new ComfySchema({ embeddings: [], spec: {} })
   }

   /** false only when a requirement is known missing; an undecided one passes with a warning (manager.matchRequirements) */
   matchRequirements = (requirements: Requirements[]): boolean => this.manager.matchRequirements(requirements)

   /** `missing` (known not installed, the only ones to queue for install) and `undecided` (the lists cannot say) */
   checkRequirements = (requirements: Requirements[]): { missing: Requirements[]; undecided: Requirements[] } =>
      this.manager.checkRequirements(requirements)

   // ----- Rotating srever logs -----

   /** server sent by the comfy-manager plugin */
   readonly serverLogs: ServerLog[] = []

   /** if true, request ComfyUI to forward logs */
   private wantLog: boolean = true

   /** maximum amount of logs to keep in memory */
   readonly maxLogs: number = 200

   /** last log id received */
   private logId: number = 0

   /** toggle server log forwarding so comfy-ts can  */
   toggleServerLogs = (): Promise<unknown> => {
      this.wantLog = !this.wantLog
      return this.manager.configureLogging(this.wantLog)
   }

   addLog = (content: string): void => {
      if (this.serverLogs.length > this.maxLogs) this.serverLogs.shift()
      const d = new Date().toISOString().slice(11, 19)
      this.serverLogs.push({ content, id: this.logId++, at: d })
   }

   // ----- Misc helpers if you work with a local Comfy -----

   /** root install of ComfyUI on the host filesystem */
   get absolutePathToComfyUI(): Maybe<string> {
      return this.data.installType?.absolutePathToComfyRoot
   }

   // ----- Misc helpers if you work with a local Comfy -----

   get manager(): ComfyManager {
      const value = new ComfyManager(this)
      Object.defineProperty(this, 'manager', { value })
      return value
   }

   // INIT -----------------------------------------------------------------------------
   installCustomNodeByFile = async (customNodeFile: KnownComfyPluginURL): Promise<boolean> => {
      const manager = comfyts.registry
      const plugin: ComfyManagerPluginInfo | undefined = manager.plugins_byFile.get(customNodeFile)
      if (plugin == null) throw new Error(`Unknown custom node for file: "${customNodeFile}"`)
      return this.manager.installPlugin(plugin)
   }

   installCustomNodeByTitle = async (customNodeTitle: KnownComfyPluginTitle): Promise<boolean> => {
      const manager = comfyts.registry
      const plugin: ComfyManagerPluginInfo | undefined = manager.plugins_byTitle.get(customNodeTitle)
      if (plugin == null) throw new Error(`Unknown custom node for title: "${customNodeTitle}"`)
      return this.manager.installPlugin(plugin)
   }

   installCustomNode = async (customNode: ComfyManagerPluginInfo): Promise<boolean> => {
      return this.manager.installPlugin(customNode)
   }

   // URLS -----------------------------------------------------------------------------
   getServerHostHTTP(): string {
      return renderHttpBase(this.base)
   }

   getWSUrl = (): string => {
      return renderWsUrl(this.base)
   }

   // HTTP -----------------------------------------------------------------------------
   /** extra headers + X-API-Key, for every http request AND the ws upgrade */
   private authHeaders(): Record<string, string> {
      const out: Record<string, string> = {}
      if (this.data.headers != null) Object.assign(out, this.data.headers)
      if (this.data.apiKey != null) out['X-API-Key'] = this.data.apiKey
      return out
   }

   /** remembered /api-prefix verdict for this host; null until first probed */
   private _apiPrefix: boolean | null = null

   /**
    * the ONE http path to this host: joins basePath, injects X-API-Key + extra
    * headers, prefers `/api<route>` (required by Comfy Cloud, canonical since
    * custom nodes hijack bare routes) with a bare-route fallback on 404/405 for
    * old local servers (winner memoized; the other spelling is still retried
    * when the memo misses — mixed servers exist, e.g. /internal is bare-only).
    * Auth failures throw a typed ComfyHostAuthError instead of generic noise.
    * `p.apiPrefix: false` opts a route out of the prefix game entirely.
    */
   fetch = async (route: string, init: RequestInit = {}, p: { apiPrefix?: boolean } = {}): Promise<Response> => {
      const base = this.getServerHostHTTP()
      const headers = new Headers(init.headers)
      for (const [k, v] of Object.entries(this.authHeaders())) headers.set(k, v)
      const send = (prefixed: boolean): Promise<Response> =>
         fetch(`${base}${prefixed ? '/api' : ''}${route}`, { ...init, headers })
      const missed = (res: Response): boolean => res.status === 404 || res.status === 405

      let res: Response
      if (p.apiPrefix === false) {
         res = await send(false)
      } else if (this._apiPrefix != null) {
         res = await send(this._apiPrefix)
         if (missed(res)) {
            const alt = await send(!this._apiPrefix)
            if (!missed(alt)) res = alt
         }
      } else {
         res = await send(true)
         if (missed(res)) {
            const bare = await send(false)
            if (!missed(bare)) {
               this._apiPrefix = false
               res = bare
            }
         } else {
            this._apiPrefix = true
         }
      }
      this.throwOnAuthError(res, route)
      return res
   }

   /**
    * binary download path: Comfy Cloud answers `/api/view` with a 302 to a
    * temporary signed URL. fetch only auto-strips Authorization/cookies on
    * cross-origin redirects — a custom X-API-Key WOULD be forwarded to the
    * storage host — so we follow the Location manually with a CLEAN fetch.
    */
   fetchFile = async (route: string): Promise<Response> => {
      const res = await this.fetch(route, { redirect: 'manual' })
      if (res.status >= 300 && res.status < 400) {
         const location = res.headers.get('location')
         if (location == null)
            throw new Error(`GET ${route} on host '${this.data.id}' redirected (${res.status}) without a Location`)
         void res.body?.cancel()
         return fetch(new URL(location, this.getServerHostHTTP()))
      }
      return res
   }

   private throwOnAuthError(res: Response, route: string): void {
      if (res.status === 401)
         throw new ComfyHostAuthError(
            401,
            this.data.id,
            this.data.apiKey != null
               ? `host '${this.data.id}': 401 on ${route} — API key invalid or expired`
               : `host '${this.data.id}': 401 on ${route} — host requires authentication, no apiKey configured`,
         )
      if (res.status === 402)
         throw new ComfyHostAuthError(
            402,
            this.data.id,
            `host '${this.data.id}': 402 on ${route} — insufficient credits`,
         )
      if (res.status === 429)
         throw new ComfyHostAuthError(
            429,
            this.data.id,
            `host '${this.data.id}': 429 on ${route} — subscription inactive or rate limited`,
         )
   }

   // LOGS -----------------------------------------------------------------------------
   schemaRetrievalLogs: string[] = []

   resetLog = (): void => {
      this.schemaRetrievalLogs.splice(0, this.schemaRetrievalLogs.length)
   }

   // STARTING -----------------------------------------------------------------------------
   get isConnected(): boolean {
      return this.ws?.isOpen ?? false
   }

   workflow = (p: { id?: string } = {}): ComfyWorkflow<ID> => {
      return new ComfyWorkflow(this, {
         metadata: {},
         id: p.id ? asComfyWorkflowID(p.id) : undefined,
      })
   }

   /**
    * define a re-runnable workflow: `build` re-executes with the current var
    * values on every run(). The standard contract for tweak & re-run drivers
    * (scripts, the TUI).
    */
   defineWorkflow = <V extends VarsSpec>(spec: DefineWorkflowSpec<ID, V>): DefinedWorkflow<ID, V> => {
      return new DefinedWorkflow(this, spec)
   }

   /**
    * import a workflow.json (litegraph format) as a live, editable workflow.
    * Accepts unknown: the JSON is ark-validated + normalized (parseWorkflowJson)
    * before conversion — invalid documents throw WorkflowNormalizeError.
    */
   importWorkflowJson = (json: unknown, p: { id?: string } = {}): ComfyWorkflow<ID> => {
      const canonical = parseWorkflowJson(json)
      const apiJson = convertLiteGraphToPrompt(this.schema, canonical)
      return this.importApiJson(apiJson, p)
   }

   /** import an api.json (ComfyUI prompt format) as a live, editable workflow */
   importApiJson = (json: ComfyApiJson, p: { id?: string } = {}): ComfyWorkflow<ID> => {
      const wf = new ComfyWorkflow(this, {
         apiJson: json,
         metadata: {},
         id: p.id ? asComfyWorkflowID(p.id) : undefined,
      })
      wf.onUpdate(null, wf.data) // hydrate ComfyNode instances from the json
      return wf
   }

   private _ready: Promise<void> | null = null
   private _readyResolve: (() => void) | null = null
   private _readyReject: ((e: unknown) => void) | null = null
   private _schemaStrategy: NonNullable<ConnectOptions['schema']> = 'auto'
   private _schemaMaxAgeMs: number = 24 * 3600_000

   /**
    * open the websocket; resolves once connected AND the schema is loaded.
    * Schema strategy:
    *  - 'auto' (default): reuse .comfy-ts/ cache when younger than maxAgeMs — fast starts
    *  - 'refresh': always fetch object_info + regen the sdk
    *  - 'cache': never fetch (throws when no cache exists)
    */
   connect = (p: ConnectOptions = {}): Promise<void> => {
      this.readSavedAddress()
      if (this.noAddress != null) return Promise.reject(new Error(this.noAddress))
      if (this._ready == null) {
         this._schemaStrategy = p.schema ?? 'auto'
         this._schemaMaxAgeMs = p.maxAgeMs ?? 24 * 3600_000
         this._ready = new Promise<void>((res, rej) => {
            this._readyResolve = res
            this._readyReject = rej
         })
         const timeoutMs = p.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
         if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
            this._connectTimer = setTimeout(() => {
               this.markFailed(
                  new ComfyHostUnreachableError(
                     `host '${this.data.id}' did not come up within ${timeoutMs}ms at ${this.getWSUrl()} — is ComfyUI running there ?`,
                  ),
               )
            }, timeoutMs)
            this._connectTimer.unref?.()
         }
         this.initWebsocket()
      }
      return this._ready
   }

   private _connectTimer: Maybe<ReturnType<typeof setTimeout>> = null
   private clearConnectTimer(): void {
      if (this._connectTimer != null) clearTimeout(this._connectTimer)
      this._connectTimer = null
   }

   /** close the websocket (e.g. to let a script exit) */
   disconnect = (): void => {
      this.clearConnectTimer()
      this.stopWatchdog()
      this.ws?.disconnectPermanently()
      this.ws = null
      this._ready = null
      this._readyResolve = null
      this._readyReject = null
   }

   private markReady(): void {
      this.clearConnectTimer()
      this._readyResolve?.()
      this._readyResolve = null
      this._readyReject = null
   }

   private markFailed(error: unknown): void {
      this.clearConnectTimer()
      const reject = this._readyReject
      // no pending connect = this is a RECONNECT failing on an already-live host.
      // Its retry loop is the resilience; never tear that down.
      if (reject == null) return
      this._readyResolve = null
      this._readyReject = null
      // a failed connect stays RETRYABLE: keeping the rejected promise on the
      // instance made every later connect() replay the same stale error, so a host
      // that came back was unreachable for the life of the process
      this._ready = null
      // nobody is waiting anymore: stop the 2s retry loop instead of leaking it
      this.ws?.disconnectPermanently()
      this.ws = null
      reject(error)
   }

   private async writeSDKToDisk(): Promise<void> {
      if (this.data.sdkAutoWrite === false) return
      const storage = getComfyStorage()
      const comfySchemaTs = this.schema.codegenDTS({ hostId: this.data.id })
      // skip the 4MB write when nothing changed (fast re-connects)
      if (storage.readTextIfExists(this.sdkDTSPath) === comfySchemaTs) return
      storage.writeText(this.sdkDTSPath, comfySchemaTs)
   }

   private shouldUseSchemaCache(): boolean {
      if (this._schemaStrategy === 'refresh') return false
      const mtimeMs = getComfyStorage().mtimeMs(this.comfyJSONPath)
      if (this._schemaStrategy === 'cache') {
         if (mtimeMs == null) throw new Error(`connect({schema:'cache'}) but no cache at ${this.comfyJSONPath}`)
         return true
      }
      if (mtimeMs == null) return false
      return Date.now() - mtimeMs < this._schemaMaxAgeMs
   }

   // WEBSCKET -----------------------------------------------------------------------------
   /**
    * will be created only after we've loaded cnfig file
    * so we don't attempt to connect to some default server
    * */
   ws: Maybe<ResilientWebSocketClient> = null

   /** resolves once the server assigned us a session id (first ws 'status' message) */
   private _sessionResolve: (() => void) | null = null
   private waitForSession(timeoutMs: number = 5000): Promise<void> {
      if (this.comfySessionId !== 'temp') return Promise.resolve()
      return new Promise<void>((res) => {
         this._sessionResolve = res
         // some setups never send a sid — proceed after the timeout, loudly
         setTimeout(() => {
            if (this._sessionResolve != null) {
               console.error(
                  `🔴 no session id from ${this.data.id} after ${timeoutMs}ms — executions may not route back`,
               )
               this._sessionResolve = null
               res()
            }
         }, timeoutMs).unref?.()
      })
   }

   private initWebsocket(): ResilientWebSocketClient {
      logInfo(`[👢] WEBSOCKET: starting client to ComfyUI host ${this.data.id}`)
      this.ws = new ResilientWebSocketClient({
         onConnectOrReconnect: async (): Promise<void> => {
            logInfo(`[👢] WEBSOCKET: connected to ComfyUI host ${this.data.id}`)
            this._socketIsNew = true
            // events sent while the socket was down are lost for good: each run in flight asks
            void this.reconcileRuns([...this.executions.values()], 'reconnect')
            if (this.shouldUseSchemaCache()) {
               try {
                  await this.loadSchemaFromCache()
                  // the server routes execution events by client_id: without the
                  // session id from the first 'status' message, prompts we POST
                  // would report to nobody. The slow fetch path masked this race.
                  await this.waitForSession()
                  this.markReady()
                  return
               } catch (error) {
                  console.error(`🔴 schema cache load failed, falling back to fetch`, extractErrorMessage(error))
               }
            }
            await this.fetchAndUpdateSchema()
            await this.waitForSession()
            this.markReady()
         },
         onMessage: (e: WsMessageEvent): void => this.onMessage(e),
         // a reconnect keeps the session: ComfyUI routes a prompt's events to the client_id it
         // was posted with, and drops them when that session has no socket
         url: () =>
            this.comfySessionId === 'temp'
               ? this.getWSUrl()
               : `${this.getWSUrl()}?clientId=${encodeURIComponent(this.comfySessionId)}`,
         // auth rides the upgrade headers; headerless transports (browser)
         // remap X-API-Key to ?token= inside the ws client
         headers: () => this.authHeaders(),
         onTransportDead: (e): void => this.markFailed(e),
         // nothing listening: answer NOW instead of making every caller wait out
         // the deadline. markFailed resets _ready, so the next connect() retries
         // and a host that comes back is reachable again
         onFirstConnectFailed: (e): void =>
            this.markFailed(
               new ComfyHostUnreachableError(
                  `host '${this.data.id}' is not reachable at ${this.getWSUrl()} — ${extractErrorMessage(e)}. Is ComfyUI running there ?`,
               ),
            ),
         onClose: (): void => {
            logInfo(`[👢] WEBSOCKET: closed connection to ComfyUI host ${this.data.id}`)
         },
      })
      return this.ws
   }

   _isUpdatingSchema: boolean = false
   get isUpdatingSchema(): boolean {
      return this._isUpdatingSchema
   }
   set isUpdatingSchema(v: boolean) {
      this._isUpdatingSchema = v
   }

   schemaUpdateResult: SchemaUpdateResult = null

   private _schemaFromCache: Promise<void> | null = null

   /** load the schema from .comfy-ts/hosts/<id>/ without connecting (offline workflows, fast starts).
    * idempotent like connect(): N co-imported modules parse the ~4MB cache once.
    * A MISSING cache degrades LOUDLY to the base types instead of failing the
    * module import (a fresh consumer project has no cache yet — the bundled
    * examples must still open in the TUI; run() fetches the real schema through
    * connect() anyway). Not memoized in that case, so a later gen/connect retries. */
   loadSchemaFromCache(): Promise<void> {
      if (this._schemaFromCache == null && !getComfyStorage().exists(this.comfyJSONPath)) {
         toastError(
            `no schema cache for host '${this.data.id}' at ${this.comfyJSONPath} — continuing with base types (no node/model unions); run \`comfy-ts gen --id ${this.data.id} --host <url>\` or connect() once to create it`,
         )
         return Promise.resolve()
      }
      this._schemaFromCache ??= (async (): Promise<void> => {
         const object_info_json = comfyts.readJSON_<ComfySchemaJSON>(this.comfyJSONPath)
         const embeddings_json = comfyts.readJSON_<string[]>(this.embeddingsPath, [])

         // update schema
         this.schema.update({ spec: object_info_json, embeddings: embeddings_json })
         this.schema.RUN_BASIC_CHECKS()

         // the on-disk sdk was generated from this same cache — only write when missing
         if (!getComfyStorage().exists(this.sdkDTSPath)) await this.writeSDKToDisk()
      })().catch((e: unknown) => {
         this._schemaFromCache = null // a missing cache must stay retryable (e.g. after gen:sdk)
         throw e
      })
      return this._schemaFromCache
   }

   /** POST a JSON route through host.fetch (/api preferred, bare fallback) */
   private postJSON_ = async (route: string, body: unknown): Promise<void> => {
      const res = await this.fetch(route, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`POST ${route} failed on ${this.getServerHostHTTP()}: ${res.status}`)
   }

   /** GET a json route for the run checks: an answer that is not json (a 404, a 405, a page) means the
    * host has no such route, a HostRouteUnusableError; a network failure stays a plain error */
   private fetchReconcileJSON_ = async (route: string): Promise<unknown> => {
      const res = await this.fetch(route)
      const contentType = res.headers.get('content-type') ?? ''
      if (res.ok && contentType.includes('json')) return res.json()
      void res.body?.cancel()
      throw new HostRouteUnusableError(`GET ${route} answered ${res.status} ${contentType || 'no content-type'}`)
   }

   /** one prompt's `GET /history/<id>` reply, `{}` while the host has no entry for it */
   fetchHistory = (promptId: PromptID): Promise<unknown> => {
      return this.fetchReconcileJSON_(`/history/${encodeURIComponent(promptId)}`)
   }

   /** the ids of the prompts waiting or running on this host, every client counted (`GET /queue`) */
   fetchQueuedPromptIds = async (): Promise<Set<string>> => {
      const json = await this.fetchReconcileJSON_('/queue')
      const ids = new Set<string>()
      for (const key of ['queue_running', 'queue_pending']) {
         const list: unknown = typeof json === 'object' && json != null ? Reflect.get(json, key) : null
         if (!Array.isArray(list)) throw new HostRouteUnusableError(`GET /queue has no ${key} list`)
         // an item of another shape (a cloud host) could hide a run: refuse the whole answer
         for (const item of list) {
            if (!Array.isArray(item) || typeof item[1] !== 'string')
               throw new HostRouteUnusableError(`GET /queue: an item of ${key} is not [number, prompt_id, …]`)
            ids.add(item[1])
         }
      }
      return ids
   }

   /** why runs on this host are never checked over http: its /queue or /history is not ComfyUI's
    * (a cloud host). Null while both answered as ComfyUI does, or were never asked */
   reconcileOff: string | null = null

   /** @internal a failed run check: true when it proved the host has no usable route (the checks then
    * stop for good, said once), false for a passing failure the caller reports */
   noteReconcileFailure(e: unknown): boolean {
      if (!(e instanceof Error) || e.name !== 'HostRouteUnusableError') return false
      if (this.reconcileOff == null) {
         this.reconcileOff = e.message
         this.stopWatchdog()
         logInfo(`host '${this.data.id}': ${e.message}, not the ComfyUI shape: runs here are not checked over http, they wait for their events`)
      }
      return true
   }

   /** fetchQueuedPromptIds, null when the queue did not answer (logged once per message) or has another
    * shape: a run is then never declared lost */
   fetchQueuedPromptIdsOrNull = async (): Promise<Set<string> | null> => {
      try {
         return await this.fetchQueuedPromptIds()
      } catch (e) {
         if (this.noteReconcileFailure(e)) return null
         const msg = extractErrorMessage(e)
         if (!this._loggedQueueProblems.has(msg)) {
            this._loggedQueueProblems.add(msg)
            toastError(`host '${this.data.id}': its queue did not answer (${msg}); no run is failed as lost until it does`)
         }
         return null
      }
   }
   private _loggedQueueProblems = new Set<string>()

   // RUN WATCHDOG (architecture.md, ResilientWebsocket.ts) -------------------------------
   /** a check needs the WHOLE socket quiet this long, and the run itself too */
   runSilenceMs: number = 1000
   /** the wait doubles after each check that ends no run, up to this; any ws message resets it */
   runSilenceMaxMs: number = 30_000
   private _silenceWaitMs: number | null = null
   private _lastCheckAt: number = 0
   private _checking: boolean = false
   private _watchdog: Maybe<ReturnType<typeof setInterval>> = null

   /** @internal a new run routes its ws messages here, and the watchdog watches it */
   trackExecution(execution: ComfyExecution): void {
      this.executions.set(execution.data.id, execution)
      // a run with no socket (tests that drive messages by hand) has nothing to watch
      if (this.ws == null || this._watchdog != null || this.reconcileOff != null) return
      this._watchdog = setInterval(() => this.watchdogTick(), Math.min(250, this.runSilenceMs))
      this._watchdog.unref?.()
   }

   private stopWatchdog(): void {
      if (this._watchdog != null) clearInterval(this._watchdog)
      this._watchdog = null
   }

   /** a socket that hears no broadcast and no event for a while is deaf, or the host runs one long
    * quiet node: ask. A run queued behind a talking host is never asked about */
   private watchdogTick(): void {
      if (this.executions.size === 0 || this.ws == null) return this.stopWatchdog()
      if (this._checking) return
      const now = Date.now()
      const wait = this._silenceWaitMs ?? this.runSilenceMs
      if (now - Math.max(this.lastWsMessageAt ?? 0, this._lastCheckAt) < wait) return
      const due = [...this.executions.values()].filter((e) => !e.reconciling && now - e.lastHeardAt >= this.runSilenceMs)
      if (due.length === 0) return
      this._checking = true
      void this.reconcileRuns(due, 'silence').finally(() => {
         this._checking = false
         this._lastCheckAt = Date.now()
         this._silenceWaitMs = Math.min(wait * 2, this.runSilenceMaxMs)
      })
   }

   /** @internal one queue read for all the runs, then the history of each run not in it. A run that
    * ends from its history while the socket looked fine means the socket hears nothing: ComfyUI removes
    * a session BY KEY when a socket's handler ends, so an old handler that ends after a reconnect evicts
    * the new socket of the same session. A clean close lets the server end that handler first */
   async reconcileRuns(runs: ComfyExecution[], why: 'reconnect' | 'silence'): Promise<void> {
      if (this.reconcileOff != null) return
      const todo = runs.filter((r) => !r.reconciling)
      if (todo.length === 0) return
      for (const r of todo) r.beginReconcile(why)
      const queued = await this.fetchQueuedPromptIdsOrNull()
      if (this.reconcileOff != null) {
         for (const r of todo) r.reconciling = false
         return
      }
      const verdicts = await Promise.all(todo.map((r) => r.reconcile(queued)))
      if (why === 'silence' && verdicts.includes('history') && this.ws?.isOpen === true) {
         toastError(`host '${this.data.id}': a run ended without its end reaching the socket, which hears nothing; reconnecting`)
         this.ws.reconnect()
      }
   }


   /** drop every PENDING prompt from the server queue (the running one keeps going) */
   clearQueue = (): Promise<void> => {
      return this.postJSON_('/queue', { clear: true })
   }

   /** a repeat interrupt for the same running prompt inside this window reuses the first request */
   interruptCoalesceMs = 3000
   private _lastInterrupt: { promptID: PromptID | null; at: number; req: Promise<void> } | null = null

   /** interrupt the CURRENTLY RUNNING prompt. A burst of /interrupt posts can make the ComfyUI
    * python process quit, so repeats for the same prompt are coalesced into one request */
   interrupt = (): Promise<void> => {
      const now = Date.now()
      const last = this._lastInterrupt
      if (last != null && last.promptID === this.activePromptID && now - last.at < this.interruptCoalesceMs)
         return last.req
      const req = this.postJSON_('/interrupt', {})
      this._lastInterrupt = { promptID: this.activePromptID, at: now, req }
      // a failed request must not swallow the retry
      req.catch(() => {
         if (this._lastInterrupt?.req === req) this._lastInterrupt = null
      })
      return req
   }

   // HISTORY SCRUB (architecture.md item 14) -------------------------------------------
   // deletes the server-side history ENTRY (workflow JSON, prompts, output
   // filenames) — never files: the ephemeral tier creates none to begin with

   /** delete ONE prompt's server history entry */
   deleteHistory = (promptId: string): Promise<void> => {
      return this.postJSON_('/history', { delete: [promptId] })
   }

   /** wipe the server's WHOLE prompt history (every user of that server) */
   clearHistory = (): Promise<void> => {
      return this.postJSON_('/history', { clear: true })
   }

   // SERVER LOGS ----------------------------------------------------------------------
   // /internal routes are served bare (no /api prefix, no custom-node hijacks)

   /** the `--preview-method` this host was launched with, read from `GET /system_stats`.
    * `'none'` (ComfyUI's default) means no live preview frame will ever arrive; null = the host
    * does not publish its launch flags (a cloud host), so only a run can tell */
   fetchPreviewMethod = async (): Promise<PreviewMethod | null> => {
      const res = await this.fetch('/system_stats', {})
      if (!res.ok) throw new Error(`GET /system_stats failed: ${res.status}`)
      return previewMethodFromSystemStats(await res.json())
   }

   /** jobs waiting or running on this host, every client counted (`GET /prompt`) */
   fetchQueueSize = async (p: { timeoutMs?: number } = {}): Promise<number> => {
      const res = await this.fetch('/prompt', { signal: AbortSignal.timeout(p.timeoutMs ?? 3000) })
      if (!res.ok) throw new Error(`GET /prompt failed: ${res.status}`)
      const size = queueRemainingOf(await res.json())
      if (size == null) throw new Error(`GET /prompt: no exec_info.queue_remaining in the reply`)
      return size
   }

   /** runs started through DefinedWorkflow.run() and not finished yet: counted from the call,
    * before the prompt reaches the server queue, so runs started together spread out */
   runsInFlight = 0

   /** the server's recent console buffer (entries are write CHUNKS, not lines) */
   fetchRawLogs = async (): Promise<{ entries: LogEntry[] }> => {
      const res = await this.fetch('/internal/logs/raw', {}, { apiPrefix: false })
      if (!res.ok) throw new Error(`GET /internal/logs/raw failed: ${res.status}`)
      const json: unknown = await res.json()
      // wire tolerance (agent/coding.md cast #4): soft-validate, log, still cast
      const checked = WsMsgLogsData_ark(json)
      if (checked instanceof type.errors) {
         console.log(`[🔴] /!\\ /internal/logs/raw payload does not match schema.`)
         printArkResultInConsole(checked)
      }
      return json as { entries: LogEntry[] }
   }

   /** (un)subscribe THIS session to ws 'logs' messages — per-sid server state,
    * must be re-sent after every reconnect (see onSession) */
   subscribeLogs = async (p: { enabled: boolean; clientId: string }): Promise<void> => {
      const res = await this.fetch(
         '/internal/logs/subscribe',
         {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: p.enabled, clientId: p.clientId }),
         },
         { apiPrefix: false },
      )
      if (!res.ok) throw new Error(`PATCH /internal/logs/subscribe failed: ${res.status}`)
   }

   /** what changed on the host since this schema was loaded (src/host/schemaDrift.ts). `full: false`
    * asks only the loaders the schema has, a few KB, so it can run on a timer. Throws when the host
    * cannot be reached, which is itself the signal a caller watches for a restart */
   checkSchemaDrift = async (p: { full: boolean }): Promise<SchemaDrift> => {
      const loaded: Record<string, unknown> = this.schema.data.spec
      // no schema loaded yet (a TUI probes a host before its first run loads one): nothing to compare
      if (Object.keys(loaded).length === 0) return { nodes: null, models: [] }
      const live: Record<string, unknown> = {}
      if (p.full) Object.assign(live, await this.fetchJSON_<Record<string, unknown>>('/object_info'))
      else
         for (const m of MODEL_LISTS)
            if (loaded[m.node] != null)
               Object.assign(live, await this.fetchJSON_<Record<string, unknown>>(`/object_info/${m.node}`))
      return diffSchemas({ loaded, live, full: p.full })
   }

   /** GET a JSON route through host.fetch (/api preferred, bare fallback) */
   private fetchJSON_ = async <T>(route: string): Promise<T> => {
      const base = this.getServerHostHTTP()
      const res = await this.fetch(route)
      if (!res.ok) throw new Error(`GET ${route} failed on ${base}: ${res.status}`)
      const contentType = res.headers.get('content-type') ?? ''
      if (!contentType.includes('json'))
         throw new Error(`GET ${route} on ${base} answered '${contentType || 'no content-type'}' instead of json`)
      return (await res.json()) as T
   }

   /** retrieve the comfy spec from the schema*/
   fetchAndUpdateSchema = async (): Promise<void> => {
      try {
         this.isUpdatingSchema = true
         // 1 ------------------------------------
         // download object_info (prefer /api/*: custom nodes hijack bare routes,
         // e.g. lora-manager serves HTML at /embeddings)
         const object_info_json = await this.fetchJSON_<{ [key: string]: ComfySchemaJSON[string] }>('/object_info')
         const object_info_str = readableStringify(object_info_json, 4)
         getComfyStorage().writeText(this.comfyJSONPath, object_info_str)
         // use ark to check if payload match the type, and display errors if not
         const res = ComfySchemaJSON_ark(object_info_json)
         if (res instanceof type.errors) {
            printArkResultInConsole(res)
         }

         // 2 ------------------------------------
         // download embeddings
         const embeddings_json = await this.fetchJSON_<EmbeddingName[]>('/embeddings').catch(
            () => [] as EmbeddingName[],
         )
         getComfyStorage().writeText(this.embeddingsPath, JSON.stringify(embeddings_json))

         // 3 ------------------------------------
         // update schema
         this.schema.update({ spec: object_info_json, embeddings: embeddings_json })
         this.schema.RUN_BASIC_CHECKS()

         // 3 ------------------------------------
         // regen sdk
         await this.writeSDKToDisk()
         this.isUpdatingSchema = false
         this.schemaUpdateResult = { type: 'success' }
      } catch (error) {
         this.isUpdatingSchema = false
         this.schemaUpdateResult = { type: 'error', error: error }

         console.error(error)
         console.error('🔴 FAILURE TO GENERATE the typed sdk', extractErrorMessage(error))

         const schemaExists = getComfyStorage().exists(this.sdkDTSPath)
         if (!schemaExists) await this.writeSDKToDisk()
         this.markFailed(error)
      } finally {
         this.isUpdatingSchema = false
      }
   }

   /** executions we started */
   executions: Map<PromptID, ComfyExecution> = new Map()

   /** buffer in case we receive packets out of order */
   _pendingMsgs = new Map<PromptID, PendingWsItem[]>()

   /** the active prompt currently running on this host */
   private activePromptID: PromptID | null = null

   /** method to either execute or buffer the incoming message */
   routeOrBuffer(prompt_id: PromptID, msg: PromptRelated_WsMsg): void {
      this.activePromptID = prompt_id
      const prompt = this.executions.get(prompt_id)

      // case 1. no prompt yet => just store the messages
      if (prompt == null) {
         const msgs = this._pendingMsgs.get(prompt_id)
         if (msgs) msgs.push(msg)
         else this._pendingMsgs.set(prompt_id, [msg])
         return
      }
      // case 2. prompt exists => send the messages
      prompt.onPromptRelatedMessage(msg)
   }

   /** the last raw preview frame; `latentPreview` decodes it only when read */
   private _latentFrame: Maybe<{ data: ArrayBuffer; promptID: Maybe<PromptID>; receivedAt: number_Timestamp }> = null
   private _latentPreview: Maybe<LatentPreview> = null

   /** the latent image beeing generated, in case you want to display it. Built on read: a
    * session that never reads it never decodes a frame nor holds an object url */
   get latentPreview(): Maybe<LatentPreview> {
      if (this._latentPreview != null || this._latentFrame == null) return this._latentPreview
      const frame = parsePreviewFrame(this._latentFrame.data)
      const blob = new Blob([frame.bytes], { type: frame.mime })
      this._latentPreview = {
         blob,
         url: URL.createObjectURL(blob),
         receivedAt: this._latentFrame.receivedAt,
         promptID: this._latentFrame.promptID,
      }
      return this._latentPreview
   }

   /** byte-level latent-preview hook (e.g. TUI live preview panel) */
   onLatentPreview: Maybe<(p: { bytes: Uint8Array; mime: string; promptID: Maybe<PromptID> }) => void> = null

   /** a node's live display text, as it produces it (`PromptServer.send_progress_text`) */
   onProgressText: Maybe<(p: { nodeId: string; text: string; promptID: Maybe<PromptID> }) => void> = null

   /** fires on every ws 'status' message (queue length lives there) */
   onStatus: Maybe<(p: { queueRemaining: number }) => void> = null

   /** fires when the server assigns a NEW session id (first connect AND every
    * reconnect — per-sid server state like log subscriptions must be redone) */
   onSession: Maybe<(sid: string) => void> = null

   /** fires on ws 'logs' messages (server console stream, see subscribeLogs) */
   onLogs: Maybe<(p: { entries: LogEntry[] }) => void> = null

   /** the session assigned to us by the server */
   comfySessionId: string = 'temp' /** send by ComfyUI server */

   /** event types we already complained about on this connection (one log per type, no
    * spam); both sets clear when the server assigns a new session id */
   private _unknownBinaryFrameTypes = new Set<number>()
   private _unknownWsEventTypes = new Set<string>()

   /** the socket opened and its first 'status' has not come yet */
   private _socketIsNew: boolean = false

   /** handy to keep around */
   status: ComfyStatusData['status'] | null = null

   /** last time ANY ws message arrived — proof-of-life for the TUI probe: a
    * busy single-threaded ComfyUI stalls NEW connects while established
    * sockets keep streaming (a half-open socket receives nothing, so this
    * never revives one) */
   lastWsMessageAt: number | null = null

   /** a type 1 or 4 frame. Parsed only when someone wants it, in this order (architecture.md,
    * Live previews): the ws saver's output, the pre-registration buffer, the run's onPreview,
    * the host hook. Nobody listening = the frame is kept by reference and never copied */
   private onPreviewFrame(data: ArrayBuffer): void {
      let parsed: ParsedPreviewFrame | null = null
      const frame = (): ParsedPreviewFrame => (parsed ??= parsePreviewFrame(data))
      const promptID = this.activePromptID
      const activeExec = promptID != null ? this.executions.get(promptID) : null
      // OUTPUT, not preview: while a SaveImageWebsocket node executes, each preview-kind
      // frame IS one output image (frames follow their 'executing' message on the same
      // socket, architecture.md item 14)
      if (activeExec?.wsOutputNodeExecuting)
         return activeExec.onWsImageOutput({ bytes: frame().bytes, mime: frame().mime })
      // pre-registration window: ws messages can beat the POST /prompt response, and an
      // ephemeral output frame in that window would be the ONLY copy of the image. Buffer it
      // IN ORDER with the json messages; ComfyExecution.onCreate replays the queue and decides
      // output-vs-preview from the state at replay time
      const pending = promptID != null ? this._pendingMsgs.get(promptID) : undefined
      if (pending != null)
         pending.push({
            type: 'binary_preview_frame',
            bytes: frame().bytes,
            mime: frame().mime,
            metadata: frame().metadata,
         })
      // the object url REGISTRY holds a strong ref to its blob until revoked, and a sampler
      // emits one frame per step: revoke the outgoing one or a long session retains every latent
      if (this._latentPreview != null) URL.revokeObjectURL(this._latentPreview.url)
      this._latentPreview = null
      this._latentFrame = { data, promptID, receivedAt: Date.now() as number_Timestamp }
      if (activeExec?.onPreview != null) activeExec.onPreviewFrame(frame())
      if (this.onLatentPreview != null) this.onLatentPreview({ bytes: frame().bytes, mime: frame().mime, promptID })
   }

   onMessage(e: WsMessageEvent): void {
      this.lastWsMessageAt = Date.now()
      this._silenceWaitMs = null
      if (this.data.onWsMessageAny) this.data.onWsMessageAny(e)
      if (e.data instanceof ArrayBuffer) {
         if (isPreviewFrameType(binaryFrameType(e.data))) return this.onPreviewFrame(e.data)
         const frame = parseBinaryWsFrame(e.data)
         if (frame.kind === 'unknown' && !this._unknownBinaryFrameTypes.has(frame.eventType)) {
            // wire tolerance: log once per type, never throw (a throw per sampling
            // step is what the first live cloud run did on type 4)
            this._unknownBinaryFrameTypes.add(frame.eventType)
            console.error(`🔴 unknown binary ws frame type ${frame.eventType} from host ${this.data.id} — ignored`)
         }
         if (frame.kind === 'text') {
            // a node's live display text (`PromptServer.send_progress_text`), REPLACEMENT
            // semantics per node: each frame is that node's current text, not a delta. This is
            // the only channel on which text arrives DURING a node, so a streaming generator
            // reaches us here and nowhere else. An early frame lost to the pre-registration
            // window needs no buffering (unlike an output image): the next frame replaces it
            const exec = this.activePromptID != null ? this.executions.get(this.activePromptID) : null
            exec?.onProgressText({ nodeId: frame.nodeId, text: frame.text })
            this.onProgressText?.({ nodeId: frame.nodeId, text: frame.text, promptID: this.activePromptID })
         }
         return
      }

      let msg_: unknown = JSON.parse(String(e.data))

      // ----- routed, ignored by name, or unknown (architecture.md, ws events) -----
      const rec = typeof msg_ === 'object' && msg_ != null ? msg_ : null
      const eventType = rec != null && 'type' in rec && typeof rec.type === 'string' ? rec.type : null
      if (eventType != null && isIgnoredWsEventType(eventType)) return
      if (eventType == null || !isRoutedWsEventType(eventType)) {
         const key = eventType ?? '<no type>'
         if (this._unknownWsEventTypes.has(key)) return
         this._unknownWsEventTypes.add(key)
         console.error(
            `🔴 unknown ws event type ${JSON.stringify(key)} from host ${this.data.id}, ignored (reported once per connection)`,
         )
         return
      }

      // the reconnect resend of the running node carries no prompt_id (server.py websocket_handler)
      if (eventType === 'executing' && this.activePromptID != null && rec != null) {
         const data: unknown = Reflect.get(rec, 'data')
         if (typeof data === 'object' && data != null && !('prompt_id' in data))
            msg_ = { type: eventType, data: { ...data, prompt_id: this.activePromptID } }
      }

      // ----- soft-validate against the schema -----
      const res = WsMsg_ark(msg_)
      if (res instanceof type.errors) {
         console.log(`[🔴] /!\\ Websocket payload does not match schema.`)
         printArkResultInConsole(res)
      }
      // wire tolerance (agent/coding.md): ComfyUI drifts faster than our schema;
      // failures are logged above, then we still route best-effort
      const msg = msg_ as WsMsg

      if (msg.type === 'status') {
         if (msg.data.sid) {
            const sidChanged = msg.data.sid !== this.comfySessionId
            const socketIsNew = this._socketIsNew
            this._socketIsNew = false
            this.comfySessionId = msg.data.sid
            this._sessionResolve?.()
            this._sessionResolve = null
            // a reconnect keeps its sid (?clientId=), and still starts a new connection
            if (sidChanged || socketIsNew) {
               this._unknownWsEventTypes.clear()
               this._unknownBinaryFrameTypes.clear()
               this.onSession?.(msg.data.sid)
            }
         }
         this.status = msg.data.status
         this.onStatus?.({ queueRemaining: msg.data.status?.exec_info?.queue_remaining ?? 0 })
         return
      }

      // defer accumulation to ScriptStep_prompt
      if (msg.type === 'progress') {
         const activePromptID = this.activePromptID
         if (activePromptID == null) {
            console.log(`❌ received a 'progress' msg, but activePromptID is not set`)
            return
         }
         this.routeOrBuffer(activePromptID, msg)
         return
      }
      if (
         msg.type === 'execution_start' ||
         msg.type === 'execution_cached' ||
         msg.type === 'execution_error' ||
         msg.type === 'execution_interrupted' ||
         msg.type === 'execution_success' ||
         msg.type === 'executing' ||
         msg.type === 'executed' ||
         msg.type === 'progress_state'
      ) {
         this.routeOrBuffer(msg.data.prompt_id, msg)
         return
      }

      if (msg.type === 'manager-terminal-feedback') {
         this.addLog(msg.data.data)
         return
      }

      if (msg.type === 'logs') {
         this.onLogs?.(msg.data)
         return
      }
      exhaust(msg)
   }
}

/** `exec_info.queue_remaining` of a `GET /prompt` reply, null when the shape is not there */
function queueRemainingOf(json: unknown): number | null {
   if (typeof json !== 'object' || json == null || !('exec_info' in json)) return null
   const info = json.exec_info
   if (typeof info !== 'object' || info == null || !('queue_remaining' in info)) return null
   return typeof info.queue_remaining === 'number' ? info.queue_remaining : null
}
