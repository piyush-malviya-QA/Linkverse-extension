import type { AnalysisResult } from '../background/analyze'
import type { Link, Collection } from '../types/interfaces'
import type { LinkPatch } from '../background/db'

export type { LinkPatch }

// ── Popup → SW ───────────────────────────────────────────────────────────────

export interface AnalyzeTabMessage {
  type: 'ANALYZE_TAB'
  tabId: number
  tabUrl: string
  tabTitle: string
}

export interface SaveLinkMessage {
  type: 'SAVE_LINK'
  result: AnalysisResult
  tags: string[]
  collectionId: string | null
}

export interface ListCollectionsMessage {
  type: 'LIST_COLLECTIONS'
}

export interface ListLinksMessage {
  type: 'LIST_LINKS'
}

export interface DeleteLinkMessage {
  type: 'DELETE_LINK'
  id: string
}

export interface UpdateLinkMessage {
  type: 'UPDATE_LINK'
  id: string
  tags: string[]
  collectionId: string | null
}

export interface CreateCollectionMessage {
  type: 'CREATE_COLLECTION'
  name: string
}

export interface FetchImageMessage {
  type: 'FETCH_IMAGE'
  url: string
}

/** Re-scrape a saved link's page for a fresh preview image (its signed CDN
 * URL expired) and patch it onto the link. See background/refreshImage.ts. */
export interface RefreshLinkImageMessage {
  type: 'REFRESH_LINK_IMAGE'
  id: string
}

export interface RenameCollectionMessage {
  type: 'RENAME_COLLECTION'
  id: string
  name: string
}

export interface DeleteCollectionMessage {
  type: 'DELETE_COLLECTION'
  id: string
}

export interface RenameTagMessage {
  type: 'RENAME_TAG'
  oldName: string
  newName: string
}

export interface DeleteTagMessage {
  type: 'DELETE_TAG'
  name: string
}

export interface SetActiveUserMessage {
  type: 'SET_ACTIVE_USER'
  userId: string
}

export interface SyncNowMessage {
  type: 'SYNC_NOW'
}

/** The user accepted the storage notice: record consent and start syncing. */
export interface EnableSyncMessage {
  type: 'ENABLE_SYNC'
}

/** Download the server copy into this browser, then delete it from our servers. */
export interface DeleteCloudCopyMessage {
  type: 'DELETE_CLOUD_COPY'
}

export interface FindLinkByUrlMessage {
  type: 'FIND_LINK_BY_URL'
  url: string
}

export interface PatchLinkMessage {
  type: 'PATCH_LINK'
  id: string
  patch: LinkPatch
}

export interface BulkPatchLinksMessage {
  type: 'BULK_PATCH_LINKS'
  ids: string[]
  patch: LinkPatch
}

export interface BulkDeleteLinksMessage {
  type: 'BULK_DELETE_LINKS'
  ids: string[]
}

export interface RestoreLinksMessage {
  type: 'RESTORE_LINKS'
  ids: string[]
}

export interface ReorderCollectionsMessage {
  type: 'REORDER_COLLECTIONS'
  ids: string[]
}

export interface SetCollectionColorMessage {
  type: 'SET_COLLECTION_COLOR'
  id: string
  color: string
}

export interface ImportLinksMessage {
  type: 'IMPORT_LINKS'
  links: Link[]
}

export type SWMessage =
  | AnalyzeTabMessage
  | SaveLinkMessage
  | ListCollectionsMessage
  | ListLinksMessage
  | DeleteLinkMessage
  | UpdateLinkMessage
  | CreateCollectionMessage
  | FetchImageMessage
  | RenameCollectionMessage
  | DeleteCollectionMessage
  | RenameTagMessage
  | DeleteTagMessage
  | SetActiveUserMessage
  | SyncNowMessage
  | EnableSyncMessage
  | DeleteCloudCopyMessage
  | FindLinkByUrlMessage
  | PatchLinkMessage
  | BulkPatchLinksMessage
  | BulkDeleteLinksMessage
  | RestoreLinksMessage
  | ReorderCollectionsMessage
  | SetCollectionColorMessage
  | ImportLinksMessage
  | RefreshLinkImageMessage

// ── SW → Popup ───────────────────────────────────────────────────────────────

export interface AnalysisResponse {
  type: 'ANALYSIS_RESULT'
  result: AnalysisResult
}

export interface SaveResponse {
  type: 'SAVE_RESULT'
  saved: boolean
  duplicate: boolean
  link: Link | null
}

export interface CollectionsResponse {
  type: 'COLLECTIONS_RESULT'
  collections: Collection[]
}

export interface LinksResponse {
  type: 'LINKS_RESULT'
  links: Link[]
}

export interface DeleteResponse {
  type: 'DELETE_RESULT'
  success: boolean
}

export interface UpdateResponse {
  type: 'UPDATE_RESULT'
  link: Link
}

export interface CollectionCreatedResponse {
  type: 'COLLECTION_CREATED'
  collection: Collection
}

export interface CollectionUpdatedResponse {
  type: 'COLLECTION_UPDATED'
  collection: Collection
}

export interface CollectionDeletedResponse {
  type: 'COLLECTION_DELETED'
  success: boolean
}

export interface TagUpdatedResponse {
  type: 'TAG_UPDATED'
  affected: number
}

export interface ActiveUserSetResponse {
  type: 'ACTIVE_USER_SET'
}

export interface SyncDoneResponse {
  type: 'SYNC_DONE'
  ok: boolean
  reason?: string
}

export interface CloudCopyDeletedResponse {
  type: 'CLOUD_COPY_DELETED'
  links: number
  collections: number
}

export interface ImageDataResponse {
  type: 'IMAGE_DATA'
  dataUrl: string | null
}

export interface ImageRefreshedResponse {
  type: 'IMAGE_REFRESHED'
  image: string | null
}

export interface ErrorResponse {
  type: 'ERROR'
  message: string
}

export interface LinkLookupResponse {
  type: 'LINK_LOOKUP'
  link: Link | null
}

export interface LinksUpdatedResponse {
  type: 'LINKS_UPDATED'
  links: Link[]
}

export interface CountResponse {
  type: 'COUNT'
  count: number
}

export type SWResponse =
  | AnalysisResponse
  | SaveResponse
  | CollectionsResponse
  | LinksResponse
  | DeleteResponse
  | UpdateResponse
  | CollectionCreatedResponse
  | CollectionUpdatedResponse
  | CollectionDeletedResponse
  | TagUpdatedResponse
  | ActiveUserSetResponse
  | SyncDoneResponse
  | CloudCopyDeletedResponse
  | ImageDataResponse
  | ImageRefreshedResponse
  | ErrorResponse
  | LinkLookupResponse
  | LinksUpdatedResponse
  | CountResponse
